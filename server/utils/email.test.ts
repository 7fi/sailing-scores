import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canEmail, emailMode, notificationsOn, sendEmail, siteUrl } from './email'

const config = { email: { apiKey: 'key', from: 'Scores <a@x.org>', apiUrl: 'http://stub', notifications: '' }, betterAuthSecret: 's' }
const email = { to: 'ann@x.org', subject: 'Hello\r\nBcc: all@x.org', text: 't', html: '<p>t</p>', headers: { 'X-A': '1' }, key: 'k1' }
const answer = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

beforeEach(() => {
  vi.stubGlobal('useRuntimeConfig', () => config)
  vi.stubEnv('BETTER_AUTH_URL', 'https://x.org/')
  Object.assign(config.email, { apiKey: 'key', from: 'Scores <a@x.org>', notifications: '' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('sendEmail', () => {
  it('posts to the service, with one line of subject and the key for retries', async () => {
    const fetch = answer(200)
    vi.stubGlobal('fetch', fetch)
    await sendEmail(email)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, { headers: Record<string, string>; body: string }]
    expect(url).toBe('http://stub/emails')
    expect(init.headers).toMatchObject({ authorization: 'Bearer key', 'idempotency-key': 'k1' })
    expect(JSON.parse(init.body)).toEqual({ from: 'Scores <a@x.org>', to: ['ann@x.org'], subject: 'Hello Bcc: all@x.org', text: 't', html: '<p>t</p>', headers: { 'X-A': '1' } })
  })
  it.each([
    [422, 'email'], [400, 'email'], [401, 'account'], [403, 'account'], [429, 'account'], [500, 'service'], [503, 'service'],
  ])('says whose problem a %i is', async (status, problem) => {
    vi.stubGlobal('fetch', answer(status, { name: 'why' }))
    await expect(sendEmail(email)).rejects.toMatchObject({ problem })
  })
  it('counts one the service took before as sent, but not one it is still working on', async () => {
    vi.stubGlobal('fetch', answer(409, { name: 'invalid_idempotent_request' }))
    await expect(sendEmail(email)).resolves.toBeUndefined()
    vi.stubGlobal('fetch', answer(409, { name: 'concurrent_idempotent_requests' }))
    await expect(sendEmail(email)).rejects.toMatchObject({ problem: 'service' })
  })
  it('says when the service is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('refused'))))
    await expect(sendEmail(email)).rejects.toMatchObject({ problem: 'service' })
  })
})

describe('without everything it needs, email is off', () => {
  it('without a key', async () => {
    config.email.apiKey = ''
    expect([emailMode(), canEmail(), notificationsOn()]).toEqual(['off', false, false])
    await expect(sendEmail(email)).rejects.toThrow('not set up')
  })
  it('without a from address', () => {
    config.email.from = ''
    expect(emailMode()).toBe('off')
  })
  it("without the site's address, since links can't come from the request", () => {
    vi.stubEnv('BETTER_AUTH_URL', '')
    expect([siteUrl(), emailMode()]).toEqual(['', 'off'])
  })
})

it('notifications can be turned off on their own', () => {
  expect(notificationsOn()).toBe(true)
  config.email.notifications = 'false'
  expect([canEmail(), notificationsOn()]).toEqual([true, false])
})
