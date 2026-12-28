import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canEmail, emailMode, missingEmailSettings, notificationsOn, sendEmail, siteUrl } from './email'

const sleep = vi.hoisted(() => vi.fn(async (_ms: number) => {}))
vi.mock('node:timers/promises', () => ({ setTimeout: sleep }))

const keys = { accessKeyId: 'id', secretAccessKey: 'very-secret', from: 'Scores <a@x.org>' }
const config = { email: { ...keys, region: 'us-east-1', apiUrl: 'http://stub', notifications: '' }, betterAuthSecret: 's' }
const email = { to: 'ann@x.org', subject: 'Hello', text: 't', html: '<p>t</p>' }
const answer = (status: number, body: unknown = {}) => vi.fn(async () => new Response(JSON.stringify(body), { status }))

beforeEach(() => {
  vi.stubGlobal('useRuntimeConfig', () => config)
  vi.stubEnv('BETTER_AUTH_URL', 'https://x.org/')
  Object.assign(config.email, { ...keys, notifications: '' })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('sendEmail', () => {
  it('posts to the service', async () => {
    const fetch = answer(200, { MessageId: 'm' })
    vi.stubGlobal('fetch', fetch)
    await sendEmail(email)
    expect(fetch).toHaveBeenCalledExactlyOnceWith('http://stub/v2/email/outbound-emails', expect.objectContaining({ method: 'POST', body: expect.stringContaining('ann@x.org') }))
  })
  it.each([
    ['ThrottlingException', 'Daily message quota exceeded.', 'account'],
    ['MessageRejected', 'Email address is not verified.', 'account'],
    ['MessageRejected', 'Bad content.', 'email'],
  ])('says whose problem %s, "%s" is, after one try', async (__type, message, problem) => {
    const fetch = answer(400, { __type, message })
    vi.stubGlobal('fetch', fetch)
    await expect(sendEmail(email)).rejects.toMatchObject({ problem, message: `The email service said 400: ${__type}, ${message}` })
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('waits a little and tries again when it goes too fast, but not forever', async () => {
    const tooFast = () => new Response(JSON.stringify({ __type: 'TooManyRequestsException', message: 'Maximum sending rate exceeded.' }), { status: 429 })
    const fetch = vi.fn(async () => tooFast())
    vi.stubGlobal('fetch', fetch.mockResolvedValueOnce(tooFast()).mockResolvedValueOnce(new Response('{}')))
    await sendEmail(email)
    expect(fetch).toHaveBeenCalledTimes(2)
    fetch.mockClear()
    await expect(sendEmail(email)).rejects.toMatchObject({ problem: 'account' })
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(sleep.mock.calls).toEqual([[1000], [1000], [2000], [4000]])
  })
  it('says when the service is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new Error('refused'))))
    await expect(sendEmail(email)).rejects.toMatchObject({ problem: 'service' })
  })
})

describe('without everything it needs, email is off', () => {
  it('without a key', async () => {
    Object.assign(config.email, { accessKeyId: '', secretAccessKey: '', from: '' })
    expect([emailMode(), canEmail(), notificationsOn()]).toEqual(['off', false, false])
    expect(missingEmailSettings()).toEqual([])
    await expect(sendEmail(email)).rejects.toThrow('not set up')
  })
  it.each([
    ['accessKeyId', 'NUXT_EMAIL_ACCESS_KEY_ID'], ['secretAccessKey', 'NUXT_EMAIL_SECRET_ACCESS_KEY'], ['from', 'NUXT_EMAIL_FROM'],
  ] as const)('without %s, and says which setting is missing', (name, variable) => {
    expect(missingEmailSettings()).toEqual([])
    config.email[name] = ''
    expect([emailMode(), missingEmailSettings()]).toEqual(['off', [variable]])
  })
  it("without the site's address, since links can't come from the request", () => {
    vi.stubEnv('BETTER_AUTH_URL', '')
    expect([siteUrl(), emailMode(), missingEmailSettings()]).toEqual(['', 'off', ['BETTER_AUTH_URL']])
  })
})

it('notifications can be turned off on their own', () => {
  expect(notificationsOn()).toBe(true)
  config.email.notifications = 'false'
  expect([canEmail(), notificationsOn()]).toEqual([true, false])
})
