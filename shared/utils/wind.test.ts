import { describe, expect, it } from 'vitest'
import { compass, meanDirection, summarizeDays, weatherLabel, windText } from './wind'

describe('wind helpers', () => {
  it('names compass points', () => {
    expect([0, 11, 12, 225, 350, 359, 360, -90].map(compass)).toEqual(['N', 'N', 'NNE', 'SW', 'N', 'N', 'N', 'W'])
  })

  it('averages directions around north instead of through south', () => {
    expect(compass(meanDirection([350, 10], [10, 10])!)).toBe('N')
    expect(meanDirection([90, 270], [5, 5])).toBeNull()
    // The stronger wind dominates.
    expect(compass(meanDirection([180, 270], [2, 20])!)).toBe('W')
  })

  it('summarizes sailing hours only, per day', () => {
    const time = ['2026-12-12T08:00', '2026-12-12T10:00', '2026-12-12T13:00', '2026-12-12T16:00', '2026-12-12T17:00', '2026-12-13T11:00']
    const days = summarizeDays({
      time,
      wind_speed_10m: [30, 8.4, 12.6, 10, 30, 5],
      wind_gusts_10m: [40, 12, 19.2, 14, 40, null],
      wind_direction_10m: [0, 220, 230, 225, 0, 90],
    })
    expect(days).toEqual([
      { date: '2026-12-12', min: 8, max: 13, average: 10.3, gust: 19, direction: 'SW' },
      { date: '2026-12-13', min: 5, max: 5, average: 5, gust: null, direction: 'E' },
    ])
  })

  it('writes wind the way sailors say it', () => {
    expect(windText({ min: 8, max: 12, gust: 18, direction: 'SW' })).toBe('8–12 kt SW, gusts 18')
    expect(windText({ min: 6, max: 6, gust: 7, direction: 'N' })).toBe('6 kt N')
    expect(weatherLabel(0)).toBe('Clear')
    expect(weatherLabel(63)).toBe('Rain')
    expect(weatherLabel(null)).toBe('')
  })
})
