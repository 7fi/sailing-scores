import { runNotifications } from '../notifications/job'
import { EVERY_MINUTES } from '../notifications/rules'

const EVERY_MS = EVERY_MINUTES * 60_000

/** Runs the notification job inside the site's server, every 5 minutes, on servers that send notifications by email or to devices. */
export default defineNitroPlugin((nitro) => {
  const config = useRuntimeConfig()
  const missing = missingEmailSettings()
  if (missing.length) console.warn(`Email is off. Only some of its settings are there; missing: ${missing.join(', ')}.`)
  const [emails, devices] = [notificationsOn(), !!pushKey()]
  if (!emails && !devices) return

  let running = false
  async function run() {
    if (running) return
    running = true
    try {
      const { sent, failed } = await runNotifications({
        clock: { now: new Date(), timeZone: config.timezone },
        site: siteUrl(),
        siteName: config.public.siteName,
        secret: config.betterAuthSecret,
        send: emails ? sendEmail : null,
        push: devices ? pushTo : null,
      })
      if (sent || failed) console.log(`Notifications: ${sent} sent${failed ? `, ${failed} failed` : ''}`)
    } catch (err) {
      console.error('The notification job failed:', err)
    } finally {
      running = false
    }
  }
  // A little after starting, so that a deploy that keeps failing doesn't also keep sending.
  const start = setTimeout(run, 30_000)
  const timer = setInterval(run, EVERY_MS)
  nitro.hooks.hook('close', () => {
    clearTimeout(start)
    clearInterval(timer)
  })
})
