/**
 * Sending email, through Resend's HTTPS API (many hosts block SMTP). Nothing else knows which service it is,
 * so changing provider means changing only `sendEmail`. What emails say is in server/email and server/notifications.
 */
import { oneLine } from '../email/letter'

export interface Email {
  to: string
  subject: string
  text: string
  html: string
  headers?: Record<string, string>
  /** The same for every try of one email. The service sends it once, however often it's asked (for a day). */
  key?: string
}

/**
 * Why an email wasn't sent.
 * - `email`: the service won't take this one as it is, so there's no point in trying again.
 * - `account`: it refuses all of ours for now (key, domain, quota). This one certainly hasn't gone out.
 * - `service`: it can't be reached or is broken. This one may have gone out all the same.
 */
export class EmailError extends Error {
  constructor(
    message: string,
    readonly problem: 'email' | 'account' | 'service',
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
  const { apiKey, from } = useRuntimeConfig().email
  if (!siteUrl()) return 'off'
  if (apiKey) return from ? 'send' : 'off'
  return import.meta.dev ? 'log' : 'off'
}

export const canEmail = () => emailMode() !== 'off'

/** Whether this server sends notifications. Not in development unless asked to (see nuxt.config.ts). */
export function notificationsOn(): boolean {
  const { email, betterAuthSecret } = useRuntimeConfig()
  const setting = String(email.notifications).trim().toLowerCase()
  // Unsubscribe links are signed with the secret.
  return canEmail() && !!betterAuthSecret && (setting ? setting === 'true' || setting === '1' : !import.meta.dev)
}

/** Resolves once the service has taken the email. Throws an EmailError if it didn't. */
export async function sendEmail({ to, subject, text, html, headers = {}, key }: Email): Promise<void> {
  const { apiKey, apiUrl, from } = useRuntimeConfig().email
  const mode = emailMode()
  if (mode === 'off') throw new EmailError('Email is not set up.', 'account')
  if (mode === 'log') {
    console.log(`\n--- Email (not sent: no NUXT_EMAIL_API_KEY) ---\nTo: ${to}\nSubject: ${oneLine(subject)}\n\n${text}\n---\n`)
    return
  }

  let res: Response
  try {
    res = await fetch(`${apiUrl}/emails`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiKey}`,
        'content-type': 'application/json',
        ...(key ? { 'idempotency-key': key } : {}),
      },
      body: JSON.stringify({ from, to: [to], subject: oneLine(subject), text, html, headers }),
      signal: AbortSignal.timeout(15_000),
    })
  } catch (err) {
    throw new EmailError(`Could not reach the email service: ${err instanceof Error ? err.message : err}`, 'service')
  }
  if (res.ok) return
  const problem = (await res.json().catch(() => null)) as { name?: string; message?: string } | null
  // This email was taken before, and its contents have changed since we last asked. It has gone out.
  if (res.status === 409 && problem?.name === 'invalid_idempotent_request') return
  throw new EmailError(
    `The email service said ${res.status}: ${problem?.name ?? 'no reason'}${problem?.message ? `, ${problem.message}` : ''}`,
    [400, 422].includes(res.status) ? 'email' : [401, 403, 429].includes(res.status) ? 'account' : 'service',
  )
}
