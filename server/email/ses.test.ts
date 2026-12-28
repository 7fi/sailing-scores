import { createHash, createHmac } from 'node:crypto'
import { AwsV4Signer } from 'aws4fetch'
import { describe, expect, it } from 'vitest'
import { senderAddress, sesError, sesRequest } from './ses'

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')
const hmac = (key: string | Buffer, text: string) => createHmac('sha256', key).update(text).digest()

/** AWS's signature worked out the way AWS describes it, without the package that makes ours. Null if the header isn't one. */
function rightSignature(request: { method: string; url: string; headers: Headers; body: string }, secret: string): string | null {
  const [, scope, names] = /^AWS4-HMAC-SHA256 Credential=[^/]+\/(\S+), SignedHeaders=(\S+), Signature=[0-9a-f]{64}$/.exec(request.headers.get('authorization') ?? '') ?? []
  if (!scope || !names) return null
  const { host, pathname } = new URL(request.url)
  const headers = names.split(';').map((n) => `${n}:${n === 'host' ? host : request.headers.get(n)}\n`).join('')
  const canonical = [request.method, pathname, '', headers, names, sha256(request.body)].join('\n')
  const key = scope.split('/').reduce<string | Buffer>((k, part) => hmac(k, part), `AWS4${secret}`)
  return hmac(key, ['AWS4-HMAC-SHA256', request.headers.get('x-amz-date'), scope, sha256(canonical)].join('\n')).toString('hex')
}
const signature = (headers: Headers) => headers.get('authorization')?.split('Signature=')[1]

const settings = { accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', region: 'eu-west-1', from: 'Scores <a@x.org>', apiUrl: '' }
const email = { to: 'ann@x.org', subject: 'Régate\r\nBcc: all@x.org', text: 'Zoë ⛵', html: '<p>Zoë ⛵</p>', headers: { 'List-Unsubscribe': '<https://x.org/u>' } }

describe('signing', () => {
  it("gives the signature AWS publishes for its example (post-x-www-form-urlencoded in AWS's test suite)", async () => {
    const example = { method: 'POST', url: 'https://example.amazonaws.com/', body: 'Param1=value1' }
    const signed = await new AwsV4Signer({
      ...example, ...settings, headers: { 'content-type': 'application/x-www-form-urlencoded' }, region: 'us-east-1', service: 'service', datetime: '20150830T123600Z', allHeaders: true,
    }).sign()
    const published = 'ff11897932ad3f4e8b18135d722051e5ac45fc38421b1da7b9d196a0fe09473a'
    expect(signature(signed.headers)).toBe(published)
    expect(rightSignature({ ...example, headers: signed.headers }, settings.secretAccessKey)).toBe(published)
  })
  it('signs an email for SES in its region, with its content type', async () => {
    const { url, init } = await sesRequest(email, settings)
    const sent = { method: init.method, url, headers: init.headers, body: init.body as string }
    expect(sent.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/eu-west-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-date, /)
    expect(signature(sent.headers)).toBe(rightSignature(sent, settings.secretAccessKey))
    expect(signature(sent.headers)).not.toBe(rightSignature({ ...sent, body: `${sent.body} ` }, settings.secretAccessKey))
    expect(signature(sent.headers)).not.toBe(rightSignature(sent, 'another secret'))
  })
})

describe('the request', () => {
  it('goes to SES in the region, or to a stand-in', async () => {
    const urlFor = async (change: object) => (await sesRequest(email, { ...settings, ...change })).url
    expect(await urlFor({})).toBe('https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails')
    expect(await urlFor({ region: '' })).toBe('https://email.us-east-1.amazonaws.com/v2/email/outbound-emails')
    expect(await urlFor({ apiUrl: 'http://127.0.0.1:3999' })).toBe('http://127.0.0.1:3999/v2/email/outbound-emails')
  })
  it('has the email in it, with one line of subject', async () => {
    const { init } = await sesRequest(email, settings)
    expect(JSON.parse(init.body as string)).toEqual({
      FromEmailAddress: 'Scores <a@x.org>',
      Destination: { ToAddresses: ['ann@x.org'] },
      Content: {
        Simple: {
          Subject: { Data: 'Régate Bcc: all@x.org', Charset: 'UTF-8' },
          Body: { Text: { Data: 'Zoë ⛵', Charset: 'UTF-8' }, Html: { Data: '<p>Zoë ⛵</p>', Charset: 'UTF-8' } },
          Headers: [{ Name: 'List-Unsubscribe', Value: '<https://x.org/u>' }],
        },
      },
    })
  })
})

describe('senderAddress', () => {
  const decoded = (from: string) => from.replace(/=\?UTF-8\?B\?(\S+?)\?=( (?==))?/g, (_, b64) => Buffer.from(b64, 'base64').toString())
  it('leaves ASCII as it is', () => {
    for (const from of ['a@x.org', '<a@x.org>', 'Scores <a@x.org>', '"Scores, Inc." <a@x.org>']) expect(senderAddress(from)).toBe(from)
  })
  it('encodes any other name, without its quotes', () => {
    expect(senderAddress('Régates <a@x.org>')).toBe('=?UTF-8?B?UsOpZ2F0ZXM=?= <a@x.org>')
    expect(decoded(senderAddress('"Régates, \\"Inc.\\"" <a@x.org>'))).toBe('Régates, "Inc." <a@x.org>')
  })
  it('splits a long name between characters, at 75 for each encoded word', () => {
    const from = `${'Régates ⛵ '.repeat(12).trim()} <a@x.org>`
    const words = senderAddress(from).split(' ').slice(0, -1)
    expect(words.length).toBeGreaterThan(2)
    expect(Math.max(...words.map((w) => w.length))).toBeLessThanOrEqual(75)
    expect(decoded(senderAddress(from))).toBe(from)
  })
})

describe('sesError', () => {
  const error = (status: number, type: string, message = '') => sesError(status, new Headers({ 'x-amzn-errortype': type }), { message })
  it.each([
    [403, 'InvalidSignatureException'], [403, 'UnrecognizedClientException'], [403, 'AccessDeniedException'], [400, 'ExpiredTokenException'], [403, 'SomethingNew'],
    [400, 'ThrottlingException'], [429, 'TooManyRequestsException'], [400, 'LimitExceededException'], [400, 'AccountSuspendedException'], [400, 'SendingPausedException'],
    [400, 'MailFromDomainNotVerifiedException'], [404, 'NotFoundException'],
  ])('%i %s is about the account', (status, type) => expect(error(status, type).problem).toBe('account'))
  it.each([[400, 'MessageRejected'], [400, 'BadRequestException'], [400, '']])('%i %s is about the email', (status, type) => expect(error(status, type).problem).toBe('email'))
  it.each([[500, 'InternalFailure'], [503, 'ServiceUnavailable'], [502, ''], [408, 'RequestTimeoutException']])('%i %s is about the service', (status, type) => {
    expect(error(status, type).problem).toBe('service')
  })

  it('counts an address or domain that is not verified as about the account', () => {
    const why = 'Email address is not verified. The following identities failed the check in region US-EAST-1: ann@x.org'
    expect(error(400, 'MessageRejected', why).problem).toBe('account')
  })
  it('knows a full daily quota from sending too fast', () => {
    expect(error(400, 'ThrottlingException', 'Daily message quota exceeded.')).toMatchObject({ problem: 'account', tooFast: false })
    expect(error(429, 'TooManyRequestsException', 'Maximum sending rate exceeded.')).toMatchObject({ problem: 'account', tooFast: true })
  })
  it('leaves out our signature, which AWS may quote', () => {
    const { message } = error(403, 'IncompleteSignature', 'Not a valid header: Credential=id, Signature=0123abcd')
    expect(message).toBe('The email service said 403: IncompleteSignature, Not a valid header: Credential=id, Signature=…')
  })
  it('finds the type and the message wherever they are', () => {
    const said = 'The email service said 400: SendingPausedException, Paused.'
    const type = 'SendingPausedException'
    expect(sesError(400, new Headers({ 'x-amzn-errortype': `${type}:http://internal.amazon.com/` }), { message: 'Paused.' }).message).toBe(said)
    expect(sesError(400, new Headers(), { __type: `com.amazonaws.sesv2#${type}`, Message: 'Paused.' })).toEqual({ problem: 'account', message: said, tooFast: false })
    expect(sesError(502, new Headers(), null).message).toBe('The email service said 502: no reason')
  })
})
