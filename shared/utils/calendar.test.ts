import { describe, expect, it } from 'vitest'
import { addMonths, isIsoDate, monthGrid, repeatDates, timeLabel, timeRange } from './calendar'

describe('isIsoDate', () => {
  it('takes only dates that exist', () => {
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('2026-02-29')).toBe(false)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(isIsoDate('2026-1-1')).toBe(false)
  })
})

describe('repeatDates', () => {
  it('repeats on the chosen weekdays up to and including the last day', () => {
    // Tuesday January 5, 2027, on Tuesdays and Thursdays
    expect(repeatDates('2027-01-05', [2, 4], '2027-01-14')).toEqual(['2027-01-05', '2027-01-07', '2027-01-12', '2027-01-14'])
  })
  it('keeps the first day even when it is not one of the weekdays', () => {
    expect(repeatDates('2027-01-05', [5], '2027-01-10')).toEqual(['2027-01-05', '2027-01-08'])
  })
  it('crosses a daylight saving change without skipping or doubling a day', () => {
    expect(repeatDates('2027-03-13', [0, 6], '2027-03-20')).toEqual(['2027-03-13', '2027-03-14', '2027-03-20'])
  })
})

describe('monthGrid', () => {
  it('covers the month in whole weeks, Monday first', () => {
    const december = monthGrid('2026-12')
    expect(december[0]![0]).toBe('2026-11-30')
    expect(december.at(-1)!.at(-1)).toBe('2027-01-03')
    expect(december.every((w) => w.length === 7)).toBe(true)
  })
  it('has no empty week when the month starts on Monday and ends on Sunday', () => {
    expect(monthGrid('2027-02')).toHaveLength(4)
  })
})

it('addMonths crosses years', () => {
  expect(addMonths('2026-12', 1)).toBe('2027-01')
  expect(addMonths('2026-01', -1)).toBe('2025-12')
})

it('labels times', () => {
  expect(timeLabel('00:05')).toBe('12:05 am')
  expect(timeLabel('12:00')).toBe('12 pm')
  expect(timeRange('15:30', '18:00')).toBe('3:30–6 pm')
  expect(timeRange('11:00', '13:15')).toBe('11 am–1:15 pm')
  expect(timeRange('06:00', null)).toBe('6 am')
  expect(timeRange(null, null)).toBeNull()
})
