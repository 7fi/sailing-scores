import { forgetDevice, saveDevice } from '~/services/notifications'

/**
 * Notifications on this device about new messages in the team hub's chat.
 * - `install`: iPhones and iPads only allow them for sites on the home screen, and this isn't open from there.
 * - `blocked`: the user said no, which only the browser's settings can undo.
 */
export type PushState = 'checking' | 'unavailable' | 'install' | 'blocked' | 'off' | 'on'

/** Who turned them on in this browser, so that the next person to log in here doesn't get theirs or find them on. */
const OWNER = 'push-owner'
const SCRIPT = '/hub-sw.js'

const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const registered = async () => (canPush() ? navigator.serviceWorker.getRegistration(SCRIPT) : undefined)
const subscription = async () => (await registered())?.pushManager.getSubscription()

function owner(id?: string | null): string | null {
  try {
    if (id === null) localStorage.removeItem(OWNER)
    else if (id) localStorage.setItem(OWNER, id)
    return localStorage.getItem(OWNER)
  } catch {
    return null
  }
}

/** Stop this browser from getting any, without telling the site: for after logging out, which already told it. */
export async function dropPush() {
  owner(null)
  await (await subscription())?.unsubscribe()
}

/** Take away the notification about a channel that's being read. */
export async function clearNotification(channelId: number) {
  const shown = await (await registered())?.getNotifications({ tag: `chat-${channelId}` })
  for (const n of shown ?? []) n.close()
}

export function usePush() {
  const me = useMe()
  const state = useState<PushState>('push', () => 'checking')

  async function check() {
    if (!me.value.pushKey) state.value = 'unavailable'
    else if (isApple() && !isInstalled()) state.value = 'install'
    else if (!canPush()) state.value = 'unavailable'
    else if (Notification.permission === 'denied') state.value = 'blocked'
    else state.value = Notification.permission === 'granted' && owner() === me.value.user?.id && (await subscription()) ? 'on' : 'off'
  }

  /** Must be called straight from a click, or Safari doesn't ask. */
  async function turnOn() {
    if ((await Notification.requestPermission()) !== 'granted') return check()
    await navigator.serviceWorker.register(SCRIPT)
    const { pushManager } = await navigator.serviceWorker.ready
    // One from before may be someone else's, or made with another key.
    await (await pushManager.getSubscription())?.unsubscribe()
    const key = Uint8Array.from(atob(me.value.pushKey!.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    const made = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch((err) => {
      console.error('Could not subscribe to notifications:', err)
      throw { data: { message: "This browser couldn't turn on notifications. Check that they're allowed in its settings, then try again." } }
    })
    await saveDevice(made, true)
    owner(me.value.user!.id)
    await check()
  }

  async function turnOff() {
    await forgetDevice()
    await dropPush()
    await check()
  }

  /**
   * After logging in, and each time the site opens: tell it again where this browser is, because that belongs to the
   * session, which may be a new one, and the browser can have moved it.
   */
  async function keep() {
    const user = me.value.user?.id
    const current = await subscription()
    if (current && user && me.value.pushKey) {
      if (owner() === user) await saveDevice(current, false)
      else await dropPush()
    }
    await check()
  }

  return { state, turnOn, turnOff, keep, check }
}
