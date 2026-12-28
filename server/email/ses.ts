/**
 * Amazon SES's side of sending an email: the signed request (API v2) and what its errors mean. Nothing here
 * reads settings or sends anything; that's `sendEmail` in server/utils/email.ts.
 */
import { AwsV4Signer } from 'aws4fetch'
import type { Email, EmailProblem } from '../utils/email'
import { oneLine } from './letter'

export interface SesSettings {
  accessKeyId: string
  secretAccessKey: string
  region: string
  from: string
  /** Where to send requests instead of to AWS. */
  apiUrl: string
}

const utf8 = (Data: string) => ({ Data, Charset: 'UTF-8' })

/**
 * The sender as SES wants it: a name with anything but ASCII in it has to be encoded (RFC 2047), which SES does
 * for subjects but not for this. One encoded word holds 75 characters, so a long name takes several.
 */
export function senderAddress(from: string): string {
  const [, name, address] = /^\s*(.*?)\s*(<[^<>]+>)\s*$/s.exec(from) ?? []
  if (!name || !address || /^[\x20-\x7e]*$/.test(name)) return from
  const words: string[] = []
  let word = ''
  for (const char of name.replace(/^"(.*)"$/s, '$1').replace(/\\(.)/gs, '$1')) {
    if (Buffer.byteLength(word + char) > 45) {
      words.push(word)
      word = ''
    }
    word += char
  }
  return [...words, word].map((w) => `=?UTF-8?B?${Buffer.from(w).toString('base64')}?=`).join(' ') + ` ${address}`
}

/** The request for one email, signed. A signature is good for a few minutes, so every try needs a new one. */
export async function sesRequest({ to, subject, text, html, headers = {} }: Email, settings: SesSettings) {
  const region = settings.region || 'us-east-1'
  const signed = await new AwsV4Signer({
    method: 'POST',
    url: `${settings.apiUrl || `https://email.${region}.amazonaws.com`}/v2/email/outbound-emails`,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      FromEmailAddress: senderAddress(settings.from),
      Destination: { ToAddresses: [to] },
      Content: {
        Simple: {
          Subject: utf8(oneLine(subject)),
          Body: { Text: utf8(text), Html: utf8(html) },
          Headers: Object.entries(headers).map(([Name, Value]) => ({ Name, Value })),
        },
      },
    }),
    accessKeyId: settings.accessKeyId,
    secretAccessKey: settings.secretAccessKey,
    service: 'ses',
    region,
    // AWS asks for the content type to be signed too, and aws4fetch leaves it out unless told.
    allHeaders: true,
  }).sign()
  return { url: signed.url.href, init: { method: signed.method, headers: signed.headers, body: signed.body } }
}

export interface SesError {
  problem: EmailProblem
  message: string
  /** Only sent too soon after the last one: the same request will do in a second or so. */
  tooFast: boolean
}

/** Errors about our account, key or domain, or how much it has sent, whatever the status. */
const ACCOUNT_ERRORS = new Set([
  'AccountSuspendedException', 'LimitExceededException', 'MailFromDomainNotVerifiedException', 'NotFoundException', 'SendingPausedException',
  'ThrottlingException', 'TooManyRequestsException',
])

export function sesError(status: number, headers: Headers, body: unknown): SesError {
  const { __type, message, Message } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  // "TypeException:http://..." in the header, or "com.amazonaws.ses#TypeException" in the body.
  const type = String(headers.get('x-amzn-errortype') || __type || '').split(':')[0]!.split('#').at(-1)!.trim()
  // It can quote the request's own signature back, and messages end up in the log.
  const why = String(message ?? Message ?? '').replace(/Signature=\w+/g, 'Signature=…')
  return {
    problem: problemOf(status, type, why),
    message: `The email service said ${status}: ${type || 'no reason'}${why ? `, ${why}` : ''}`,
    tooFast: /sending rate exceeded/i.test(why),
  }
}

function problemOf(status: number, type: string, why: string): EmailProblem {
  if (ACCOUNT_ERRORS.has(type) || /signature|token|access|auth|expired/i.test(type)) return 'account'
  // A new account (in the "sandbox") may only write to addresses it has verified, and says this about all others.
  if (type === 'MessageRejected' && /not verified/i.test(why)) return 'account'
  if ([401, 403, 404, 429].includes(status)) return 'account'
  return status === 400 ? 'email' : 'service'
}
