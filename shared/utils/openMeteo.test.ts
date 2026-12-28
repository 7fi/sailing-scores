import { describe, expect, it } from 'vitest'
import { ARCHIVE, FORECAST, windRequests } from './openMeteo'

const ask = (start: string, end: string) =>
  windRequests(42.359, -71.0812, start, end, '2026-12-28').map((r) => [r.url, r.query.start_date, r.query.end_date])

describe('windRequests', () => {
  it('asks the archive for old days and the forecast for recent ones', () => {
    expect(ask('2024-10-05', '2024-10-06')).toEqual([[ARCHIVE, '2024-10-05', '2024-10-06']])
    expect(ask('2026-12-20', '2026-12-21')).toEqual([[FORECAST, '2026-12-20', '2026-12-21']])
  })

  it('splits days on both sides of the line between them', () => {
    expect(ask('2026-10-05', '2026-10-12')).toEqual([
      [ARCHIVE, '2026-10-05', '2026-10-08'],
      [FORECAST, '2026-10-09', '2026-10-12'],
    ])
  })

  it('leaves out days too far ahead', () => {
    expect(ask('2027-01-10', '2027-01-20')).toEqual([[FORECAST, '2027-01-10', '2027-01-12']])
    expect(ask('2027-02-01', '2027-02-02')).toEqual([])
  })

  it('sends the place to four decimals, about ten meters', () => {
    expect(windRequests(42.35912, -71.08123, '2024-10-05', '2024-10-05', '2026-12-28')[0]!.query).toMatchObject({
      latitude: '42.3591',
      longitude: '-71.0812',
      wind_speed_unit: 'kn',
    })
  })
})
