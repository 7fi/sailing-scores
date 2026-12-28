/**
 * Sending email, through Amazon SES's HTTPS API (many hosts block SMTP). Only this and server/email/ses.ts know
 * which service it is. What emails say is in the rest of server/email and in server/notifications.
 */
import { setTimeout as sleep } from 'node:timers/promises'
import { oneLine } from '../email/letter'
import { sesError, sesRequest } from '../email/ses'

export interface Email {
  to: string
  subject: string
  text: string
  html: string
  headers?: Record<string, string>
}

/**
 * Why an email wasn't sent.
 * - `email`: the service won't take this one as it is, so there's no point in trying again.
 * - `account`: it refuses all of ours for now (key, domain, quota). This one certainly hasn't gone out.
 * - `service`: it can't be reached or is broken. This one may have gone out all the same, and SES has no way to
 *   ask or to send it only once, so another try may bring a second copy.
 */
export type EmailProblem = 'email' | 'account' | 'service'

export class EmailError extends Error {
  constructor(
    message: string,
    readonly problem: EmailProblem,
  ) {
    super(message)
  }
}

/** The site's own address, for links in emails. Never the request's Host header, which anyone can make up. */
export function siteUrl(): string {
  try {
    return new URL(process.env.BETTER_AUTH_URL ?? '').origin
  } catch {
    return ''
  }
}

/** What happens to email here: sent, printed to the console (development without a key), or nothing. */
export function emailMode(): 'send' | 'log' | 'off' {
  const { accessKeyId, secretAccessKey, from } = useRuntimeConfig().email
  if (!siteUrl()) return 'off'
  if (accessKeyId || secretAccessKey) return accessKeyId && secretAccessKey && from ? 'send' : 'off'
  return import.meta.dev ? 'log' : 'off'
}

/** If email is off because only some of the settings are there: the names of the ones that aren't. */
export function missingEmailSettings(): string[] {
  const { accessKeyId, secretAccessKey, from } = useRuntimeConfig().email
  if (emailMode() !== 'off' || !(accessKeyId || secretAccessKey || from)) return []
  const settings = { NUXT_EMAIL_ACCESS_KEY_ID: accessKeyId, NUXT_EMAIL_SECRET_ACCESS_KEY: secretAccessKey, NUXT_EMAIL_FROM: from, BETTER_AUTH_URL: siteUrl() }
  return Object.entries(settings).filter(([, value]) => !value).map(([name]) => name)
}

export const canEmail = () => emailMode() !== 'off'

/** Whether this server sends notifications. Not in development unless asked to (see nuxt.config.ts). */
export function notificationsOn(): boolean {
  const { email, betterAuthSecret } = useRuntimeConfig()
  const setting = String(email.notifications).trim().toLowerCase()
  // Unsubscribe links are signed with the secret.
  return canEmail() && !!betterAuthSecret && (setting ? setting === 'true' || setting === '1' : !import.meta.dev)
}

/** Seconds to wait when SES says we're sending too fast. A new account may send one email a second. */
const TOO_FAST_WAITS = [1, 2, 4]

/** Resolves once the service has taken the email. Throws an EmailError if it didn't. */
export async function sendEmail(email: Email): Promise<void> {
  const mode = emailMode()
  if (mode === 'off') throw new EmailError('Email is not set up.', 'account')
  if (mode === 'log') {
    console.log(`\n--- Email (not sent: no NUXT_EMAIL_ACCESS_KEY_ID) ---\nTo: ${email.to}\nSubject: ${oneLine(email.subject)}\n\n${email.text}\n---\n`)
    return
  }

  for (let tries = 0; ; tries++) {
    const { url, init } = await sesRequest(email, useRuntimeConfig().email)
    let res: Response
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) })
    } catch (err) {
      throw new EmailError(`Could not reach the email service: ${err instanceof Error ? err.message : err}`, 'service')
    }
    if (res.ok) return
    const { problem, message, tooFast } = sesError(res.status, res.headers, await res.json().catch(() => null))
    const wait = TOO_FAST_WAITS[tries]
    if (!tooFast || !wait) throw new EmailError(message, problem)
    await sleep(wait * 1000)
  }
}
