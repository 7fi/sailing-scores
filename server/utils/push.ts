/** Notifications on people's devices: web push, through the push service of each browser's maker. */
import { setTimeout as sleep } from 'node:timers/promises'
import { sendNotification, WebPushError } from 'web-push'
import type { HubChannel, HubMessage } from '../../shared/types/hub'
import type { PushNotice } from '../../shared/types/push'
import { devicesForChannel, dropEndpoint, stillUnread, type PushDevice } from '../db/queries/push'
import { chatNotice } from '../push/chat'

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

async function sendTo(device: Pick<PushDevice, 'endpoint' | 'p256dh' | 'auth'>, notice: PushNotice) {
  const { publicKey, privateKey } = useRuntimeConfig().push
  const site = siteUrl()
  for (let tries = 0; ; tries++) {
    try {
      await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, JSON.stringify(notice), {
        // Who to ask about what we send. Push services want a secure address, which development doesn't have.
        vapidDetails: { subject: site.startsWith('https:') ? site : 'mailto:nobody@example.com', publicKey, privateKey },
        TTL: KEEP_FOR,
        urgency: 'high',
        // Of those waiting for a phone that's off, only the last in each channel is kept.
        topic: notice.tag,
        timeout: 10_000,
      })
      return
    } catch (err) {
      const status = err instanceof WebPushError ? err.statusCode : 0
      const gone = status === 404 || status === 410
      const wait = !status || gone || status === 429 || status >= 500 ? WAITS[tries] : undefined
      if (wait === undefined) {
        if (gone) return void (await dropEndpoint(device.endpoint))
        // The address is a secret of its owner's, so only whose service it was.
        const why = err instanceof WebPushError ? `${status} ${err.body}` : String(err)
        console.error(`Could not send a notification through ${new URL(device.endpoint).host}: ${why}`)
        return
      }
      await sleep(wait * 1000)
    }
  }
}

/** Show that it works, right after someone turns them on. */
export const pushHello = (device: Pick<PushDevice, 'endpoint' | 'p256dh' | 'auth'>) =>
  sendTo(device, { title: 'Notifications are on', body: "You'll hear about new messages in your team's chat here.", url: '/hub', tag: 'hello', order: 0 })

/** How long someone with the hub open gets to read a message there before their devices make a sound. */
const READING_MS = 5000

/**
 * Tell people's devices about a new message. Whoever has the hub open may be reading it there, so they're
 * only told if they haven't a few seconds later. Nobody waits for this, and a restart loses what's on its way.
 */
export async function pushMessage(team: { id: number; slug: string }, channel: HubChannel, message: HubMessage) {
  if (!pushKey() || !message.author) return
  const notice = chatNotice(team.slug, channel, message)
  const devices = await devicesForChannel(team.id, channel.id, message.author.userId)
  const open = new Set(hubListeners(team.id))
  const reading = devices.filter((d) => open.has(d.userId))
  const sending = devices.filter((d) => !open.has(d.userId)).map((d) => sendTo(d, notice))
  if (reading.length) {
    await sleep(READING_MS)
    const unread = await stillUnread(message.id, [...new Set(reading.map((d) => d.userId))])
    sending.push(...reading.filter((d) => unread.has(d.userId)).map((d) => sendTo(d, notice)))
  }
  await Promise.all(sending)
}
