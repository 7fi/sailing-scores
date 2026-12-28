import { describe, expect, it } from 'vitest'
import { dayKey, windWindows } from './plan'

const charles = { latitude: 42.359, longitude: -71.0812 }
const newport = { latitude: 41.49, longitude: -71.327 }

describe('windWindows', () => {
  it('puts weekends within two weeks of each other in one request', () => {
    const windows = windWindows(
      [
        { ...charles, start: '2026-10-03', end: '2026-10-04' },
        { ...charles, start: '2026-10-10', end: '2026-10-11' },
        { ...charles, start: '2026-10-17', end: '2026-10-18' },
      ],
      new Set(),
    )
    expect(windows).toEqual([
      { ...charles, start: '2026-10-10', end: '2026-10-18', days: ['2026-10-18', '2026-10-17', '2026-10-11', '2026-10-10'] },
      { ...charles, start: '2026-10-03', end: '2026-10-04', days: ['2026-10-04', '2026-10-03'] },
    ])
  })

  it('never asks for more than two weeks at once', () => {
    const at = (day: string) => ({ ...charles, start: day, end: day })
    expect(windWindows([at('2026-10-01'), at('2026-10-14')], new Set())).toHaveLength(1)
    expect(windWindows([at('2026-10-01'), at('2026-10-15')], new Set())).toHaveLength(2)
  })

  it('asks for a place and day once, and not for days it has', () => {
    const regattas = [
      { ...charles, start: '2026-10-03', end: '2026-10-04' },
      { ...charles, start: '2026-10-04', end: '2026-10-04' },
      { ...newport, start: '2026-10-04', end: '2026-10-04' },
    ]
    const have = new Set([dayKey(charles, '2026-10-03'), dayKey(newport, '2026-10-04')])
    expect(windWindows(regattas, have)).toEqual([{ ...charles, start: '2026-10-04', end: '2026-10-04', days: ['2026-10-04'] }])
    expect(windWindows(regattas, new Set([...have, dayKey(charles, '2026-10-04')]))).toEqual([])
  })

  it("isn't fooled by a regatta that seems to last for years", () => {
    const days = windWindows([{ ...charles, start: '2016-10-03', end: '2026-10-04' }], new Set()).flatMap((w) => w.days)
    expect(days).toHaveLength(14)
  })
})
