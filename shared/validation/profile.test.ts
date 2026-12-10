import { describe, expect, it } from 'vitest'
import { myProfileInput } from './schemas'

describe('myProfileInput', () => {
  it('trims names and accepts an empty last name and no class year', () => {
    expect(myProfileInput.parse({ firstName: '  Ava ', lastName: '', gradYear: null })).toEqual({ firstName: 'Ava', lastName: '', gradYear: null })
  })
  it('requires a first name', () => {
    const r = myProfileInput.safeParse({ firstName: '   ', lastName: 'Lee', gradYear: 2027 })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('Enter a first name')
  })
  it('keeps the class year a whole number in range', () => {
    expect(myProfileInput.safeParse({ firstName: 'A', lastName: '', gradYear: 2027 }).success).toBe(true)
    for (const gradYear of [1900, 2200, 2027.5]) {
      expect(myProfileInput.safeParse({ firstName: 'A', lastName: '', gradYear }).success).toBe(false)
    }
  })
})
