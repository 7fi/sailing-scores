import { describe, expect, it } from 'vitest'
import { addDays, homeWeeks, todayIn, weekContaining, weekOf } from './weekend'

describe('homeWeeks', () => {
  it('on a Wednesday shows this weekend and next', () => {
    const [a, b] = homeWeeks('2026-12-02')
    expect(a).toMatchObject({ label: 'This weekend', start: '2026-11-30', end: '2026-12-06', saturday: '2026-12-05' })
    expect(b).toMatchObject({ label: 'Next weekend', start: '2026-12-07', end: '2026-12-13', saturday: '2026-12-12' })
  })

  it('on Saturday and Sunday the current weekend is "this weekend"', () => {
    expect(homeWeeks('2026-12-05')[0].saturday).toBe('2026-12-05')
    expect(homeWeeks('2026-12-06')[0].saturday).toBe('2026-12-05')
  })

  it('on Monday and Tuesday keeps the weekend just sailed', () => {
    for (const today of ['2026-12-07', '2026-12-08']) {
      const [a, b] = homeWeeks(today)
      expect(a).toMatchObject({ label: 'Last weekend', saturday: '2026-12-05', end: '2026-12-06' })
      expect(b).toMatchObject({ label: 'This weekend', saturday: '2026-12-12' })
    }
  })

  it('crosses month and year boundaries', () => {
    expect(homeWeeks('2026-12-30')[1]).toMatchObject({ saturday: '2027-01-09', end: '2027-01-10' })
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
  })
})

describe('todayIn', () => {
  it('uses the given timezone', () => {
    const now = new Date('2026-12-03T03:00:00Z')
    expect(todayIn('UTC', now)).toBe('2026-12-03')
    expect(todayIn('America/New_York', now)).toBe('2026-12-02')
  })
})

describe('weekOf', () => {
  it('returns the Monday–Sunday week', () => {
    expect(weekOf('2026-11-14')).toEqual({ start: '2026-11-09', end: '2026-11-15' })
    expect(weekOf('2026-11-15')).toEqual({ start: '2026-11-09', end: '2026-11-15' })
    expect(weekOf('2026-11-16')).toEqual({ start: '2026-11-16', end: '2026-11-22' })
    expect(weekOf('2026-12-30')).toEqual({ start: '2026-12-28', end: '2027-01-03' })
  })
})

describe('weekContaining', () => {
  it('gives the Monday–Sunday week with its weekend, for the home page fallback', () => {
    expect(weekContaining('2026-11-14', 'Most recent')).toEqual({
      label: 'Most recent',
      start: '2026-11-09',
      end: '2026-11-15',
      saturday: '2026-11-14',
      sunday: '2026-11-15',
    })
  })
})
