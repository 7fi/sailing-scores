import { describe, expect, it } from 'vitest'
import { myProfileInput, savedPlaceInput } from './schemas'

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

describe('savedPlaceInput', () => {
  const newport = { name: 'Newport', admin1: 'Rhode Island', country: 'United States', countryCode: 'US', latitude: 41.49, longitude: -71.31 }
  it('accepts a place as Open-Meteo describes it, with optional region and country', () => {
    expect(savedPlaceInput.parse(newport)).toEqual(newport)
    expect(savedPlaceInput.safeParse({ ...newport, admin1: null, country: null, countryCode: null }).success).toBe(true)
  })
  it('rejects a missing name, a bad country code and positions off the globe', () => {
    for (const bad of [{ name: ' ' }, { countryCode: 'usa' }, { latitude: 91 }, { longitude: -181 }]) {
      expect(savedPlaceInput.safeParse({ ...newport, ...bad }).success).toBe(false)
    }
  })
})
