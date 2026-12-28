import { describe, expect, it } from 'vitest'
import { readUnsubscribeToken, unsubscribeToken } from './unsubscribe'

const secret = 'a long secret'
const now = new Date('2026-12-07T12:00:00Z')
const token = unsubscribeToken('ann', 'followed_results', secret, now)
const daysLater = (n: number) => new Date(now.getTime() + n * 86_400_000)

describe('unsubscribe links', () => {
  it('say who and what they are for', () => {
    expect(readUnsubscribeToken(token, secret, now)).toEqual({ userId: 'ann', kind: 'followed_results' })
    expect(encodeURIComponent(token)).toBe(token)
  })
  it('work for a year', () => {
    expect(readUnsubscribeToken(token, secret, daysLater(365))).not.toBeNull()
    expect(readUnsubscribeToken(token, secret, daysLater(366))).toBeNull()
  })
  it("can't be made or changed without the secret", () => {
    const [body, mac] = token.split('.') as [string, string]
    const forged = Buffer.from(JSON.stringify(['bob', 'followed_results', 99_999])).toString('base64url')
    expect(readUnsubscribeToken(`${forged}.${mac}`, secret, now)).toBeNull()
    expect(readUnsubscribeToken(`${body}.${mac.slice(0, -2)}`, secret, now)).toBeNull()
    expect(readUnsubscribeToken(unsubscribeToken('ann', 'claims', 'another secret', now), secret, now)).toBeNull()
    expect(readUnsubscribeToken(unsubscribeToken('ann', 'claims', '', now), '', now)).toBeNull()
  })
  it('that are nonsense are refused', () => {
    for (const bad of [undefined, null, '', '.', 'a.b', 'a.b.c', `${token}.x`, ['a'], 'x'.repeat(5000)]) expect(readUnsubscribeToken(bad, secret, now)).toBeNull()
  })
})
