/** Notifications on people's devices: web push, through the push service of each browser's maker. */
import { setTimeout as sleep } from 'node:timers/promises'
import { sendNotification, WebPushError } from 'web-push'
import type { PushKind } from '../../shared/types/api'
import type { HubChannel, HubMessage } from '../../shared/types/hub'
import type { PushNotice } from '../../shared/types/push'
import { recipients, wants } from '../db/queries/notifications'
import { devicesForChannel, devicesOf, dropEndpoint, stillUnread, type PushDevice } from '../db/queries/push'
import { chatNotice, hears } from '../push/chat'

/** The public half of the site's key, which browsers ask for, or null if this site can't send any. */
export function pushKey(): string | null {
  const { publicKey, privateKey } = useRuntimeConfig().push
  return publicKey && privateKey ? publicKey : null
}

/** A phone that's off gets what it missed if it's on again within this, in seconds. */
const KEEP_FOR = 2 * 24 * 60 * 60
/**
 * Seconds to wait before trying again when a push service can't be reached, is busy, or says the browser is gone. Google's
 * says that for a few seconds about some browsers that have only just asked for notifications.
 */
const WAITS = [2, 15]

/** False if it couldn't be sent: the service said no, or the browser is gone. */
async function sendTo(device: Pick<PushDevice, 'endpoint' | 'p256dh' | 'auth'>, notice: PushNotice): Promise<boolean> {
  const { publicKey, privateKey } = useRuntimeConfig().push
  const site = siteUrl()
  for (let tries = 0; ; tries++) {
    try {
      await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(notice), {
        // Who to ask about what we send. Push services want a secure address, which development doesn't have.
        vapidDetails: { subject: site.startsWith('https:') ? site : 'mailto:nobody@example.com', publicKey, privateKey },
        TTL: KEEP_FOR,
        urgency: 'high',
        // Of those waiting for a phone that's off, only the last with each tag is kept.
        topic: notice.tag,
        timeout: 10_000,
      })
      return true
    } catch (err) {
      const status = err instanceof WebPushError ? err.statusCode : 0
      const gone = status === 404 || status === 410
      const wait = !status || gone || status === 429 || status >= 500 ? WAITS[tries] : undefined
      if (wait === undefined) {
        if (gone) await dropEndpoint(device.endpoint)
        else {
          // The address is a secret of its owner's, so only whose service it was.
          const why = err instanceof WebPushError ? `${status} ${err.body}` : String(err)
          console.error(`Could not send a notification through ${new URL(device.endpoint).host}: ${why}`)
        }
        return false
      }
      await sleep(wait * 1000)
    }
  }
}

/** Show that it works, right after someone turns them on. */
export const pushHello = (device: Pick<PushDevice, 'endpoint' | 'p256dh' | 'auth'>) =>
  sendTo(device, { title: 'Notifications are on', body: "You'll hear from your team here. Choose what about in the hub's menu, under Notifications.", url: '/hub', tag: 'hello', order: 0 })

/** Tell someone on all their devices. False if none of them took it. */
export async function pushTo(userId: string, notice: PushNotice): Promise<boolean> {
  const sent = await Promise.all((await devicesOf([userId])).map((d) => sendTo(d, notice)))
  return sent.some(Boolean)
}

/** Tell those of these people who want to hear this kind of thing, right away. Nobody waits for this. */
export async function pushNow(userIds: string[], kind: PushKind, notice: PushNotice) {
  if (!pushKey()) return
  const people = await recipients(userIds)
  await Promise.all(userIds.filter((id) => wants(people.get(id), kind, 'push')).map((id) => pushTo(id, notice)))
}

/** How long someone with the hub open gets to read a message there before their devices make a sound. */
const READING_MS = 5000

/**
 * Tell people's devices about a new message. Whoever has the hub open may be reading it there, so they're
 * only told if they haven't a few seconds later. Nobody waits for this, and a restart loses what's on its way.
 */
export async function pushMessage(team: { id: number; slug: string }, channel: HubChannel, message: HubMessage) {
  if (!pushKey() || !message.author) return
  const readers = await devicesForChannel(team.id, channel.id, message.author.userId)
  const people = await recipients([...new Set(readers.map((d) => d.userId))])
  const devices = readers.filter((d) => hears(message, d.userId, d.level, people.get(d.userId)!.choices.push))
  const notice = (d: PushDevice) => chatNotice(team.slug, channel, message, d.userId)
  const open = new Set(hubListeners(team.id))
  const reading = devices.filter((d) => open.has(d.userId))
  const sending = devices.filter((d) => !open.has(d.userId)).map((d) => sendTo(d, notice(d)))
  if (reading.length) {
    await sleep(READING_MS)
    const unread = await stillUnread(message.id, [...new Set(reading.map((d) => d.userId))])
    sending.push(...reading.filter((d) => unread.has(d.userId)).map((d) => sendTo(d, notice(d))))
  }
  await Promise.all(sending)
}
