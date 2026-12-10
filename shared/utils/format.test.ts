import { describe, expect, it } from 'vitest'
import { dateRange, monthYear, ordinal, pts, raceRanges, seasonName, seasonSlugFor } from './format'
import { parseRaceList } from '../validation/rp'

describe('format helpers', () => {
  it('collapses consecutive races into ranges', () => {
    expect(raceRanges([1, 2, 3, 5, 6, 9])).toBe('1–3, 5–6, 9')
    expect(raceRanges([4])).toBe('4')
    expect(raceRanges([])).toBe('')
  })
  it('formats ordinals, points, seasons and dates', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd'])
    expect(pts(12)).toBe('12')
    expect(pts(4.5)).toBe('4.5')
    expect(seasonName('f25')).toBe('Fall 2025')
    expect(seasonName('s26')).toBe('Spring 2026')
    expect(dateRange('2026-10-03', '2026-10-04', true)).toBe('Oct 3–4, 2026')
    expect(dateRange('2026-10-31', '2026-11-01')).toBe('Oct 31–Nov 1')
    expect(dateRange('2026-10-03', '2026-10-03')).toBe('Oct 3')
    expect(dateRange('2025-12-31', '2026-01-01')).toBe('Dec 31, 2025–Jan 1, 2026')
  })
})

describe('season helpers', () => {
  it('orders spring before fall within a year', async () => {
    const { seasonOrder } = await import('./format')
    expect(['f26', 's26', 'f25', 's25'].sort((a, b) => seasonOrder(a) - seasonOrder(b))).toEqual(['s25', 'f25', 's26', 'f26'])
  })
  it('puts fall and the following spring in one academic year', async () => {
    const { academicYear } = await import('./format')
    expect([academicYear('f25'), academicYear('s26'), academicYear('f26')]).toEqual([2025, 2025, 2026])
  })
  it('names seasons by their start date', () => {
    expect(seasonSlugFor('2026-08-22')).toBe('f26')
    expect(seasonSlugFor('2027-01-23')).toBe('s27')
  })
  it('parses its own race ranges back', () => {
    expect(parseRaceList(raceRanges([1, 2, 3, 5, 6, 9]))).toEqual([1, 2, 3, 5, 6, 9])
  })
  it('formats a timestamp as month and year in UTC', () => {
    expect(monthYear('2026-12-10T15:30:00.000Z')).toBe('Dec 2026')
    expect(monthYear('2025-01-01T00:00:00.000Z')).toBe('Jan 2025')
  })
})
