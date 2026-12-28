import { describe, expect, it } from 'vitest'
import { calendarToken, newCalendarKey, readCalendarToken } from './address'

describe('calendar addresses', () => {
  const key = newCalendarKey()
  const token = calendarToken(key, 'secret')

  it('leads back to the key, with the secret it was made with', () => {
    expect(token).toMatch(/^[\w-]{44}$/)
    expect(readCalendarToken(token, 'secret')).toBe(key)
    expect(readCalendarToken(token, 'another')).toBeNull()
    expect(readCalendarToken(token, '')).toBeNull()
  })

  it("isn't fooled by anything else", () => {
    const other = newCalendarKey()
    expect(readCalendarToken(other + token.slice(22), 'secret')).toBeNull()
    for (const wrong of ['', key, `${token}A`, ` ${token}`, token.slice(1), '../'.repeat(20)]) expect(readCalendarToken(wrong, 'secret')).toBeNull()
  })

  it('never makes the same key twice', () => {
    expect(new Set(Array.from({ length: 200 }, newCalendarKey)).size).toBe(200)
  })
})
