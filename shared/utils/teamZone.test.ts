import { describe, expect, it } from 'vitest'
import { momentIn, teamZone } from './teamZone'

describe('teamZone', () => {
  it('goes by conference, except for schools elsewhere', () => {
    const zone = (slug: string, conference: string | null) => teamZone({ slug, conference }, 'America/New_York')
    expect(zone('stanford', 'PCCSC')).toBe('America/Los_Angeles')
    expect(zone('hawaii', 'PCCSC')).toBe('Pacific/Honolulu')
    expect(zone('michigan', 'MCSA')).toBe('America/New_York')
    expect(zone('wisconsin', 'MCSA')).toBe('America/Chicago')
    expect(zone('hosei', null)).toBe('America/New_York')
  })
})

describe('momentIn', () => {
  const at = (date: string, time: string, zone = 'America/New_York') => momentIn(date, time, zone).toISOString()

  it('knows summer from winter', () => {
    expect(at('2027-01-05', '15:30')).toBe('2027-01-05T20:30:00.000Z')
    expect(at('2027-07-05', '15:30')).toBe('2027-07-05T19:30:00.000Z')
    expect(at('2027-07-05', '15:30', 'America/Los_Angeles')).toBe('2027-07-05T22:30:00.000Z')
    expect(at('2027-07-05', '15:30', 'Pacific/Honolulu')).toBe('2027-07-06T01:30:00.000Z')
    expect(at('2027-07-05', '09:00', 'Asia/Tokyo')).toBe('2027-07-05T00:00:00.000Z')
  })

  it('gets the weekends the clocks change right', () => {
    // Forward at 2 am on March 14, 2027.
    expect(at('2027-03-13', '09:30')).toBe('2027-03-13T14:30:00.000Z')
    expect(at('2027-03-14', '01:59')).toBe('2027-03-14T06:59:00.000Z')
    expect(at('2027-03-14', '02:30')).toBe('2027-03-14T07:30:00.000Z')
    expect(at('2027-03-14', '03:00')).toBe('2027-03-14T07:00:00.000Z')
    expect(at('2027-03-14', '09:30')).toBe('2027-03-14T13:30:00.000Z')
    // Back at 2 am on November 7, 2027.
    expect(at('2027-11-07', '00:30')).toBe('2027-11-07T04:30:00.000Z')
    expect(at('2027-11-07', '01:30')).toBe('2027-11-07T05:30:00.000Z')
    expect(at('2027-11-07', '02:00')).toBe('2027-11-07T07:00:00.000Z')
    expect(at('2027-11-07', '09:30')).toBe('2027-11-07T14:30:00.000Z')
  })
})
