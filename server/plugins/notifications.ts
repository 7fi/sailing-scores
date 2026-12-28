import { runNotifications } from '../notifications/job'

const EVERY_MS = 5 * 60_000

/** Runs the notification job inside the site's server, every 5 minutes, on servers that send notifications. */
export default defineNitroPlugin((nitro) => {
  const config = useRuntimeConfig()
  if (config.email.apiKey && !canEmail()) {
    console.warn('Email is off: NUXT_EMAIL_API_KEY is set, but it also needs NUXT_EMAIL_FROM and BETTER_AUTH_URL.')
  }
  if (!notificationsOn()) return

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
        send: sendEmail,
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
