import { describe, expect, it } from 'vitest'
import { isOff, readLabel, reportLabel, scheduleName, scheduleUrl, standingLabel } from './schedule'

const weekend = { startDate: '2027-03-20', endDate: '2027-03-21' }

describe('reportLabel', () => {
  it('says the days when they differ', () => {
    expect(reportLabel({ reportTime: '10:30', reportTimeLater: '09:30' }, weekend)).toBe('10:30 am Sat, 9:30 am Sun')
    expect(reportLabel({ reportTime: '09:00', reportTimeLater: '09:00' }, weekend)).toBe('9 am')
    expect(reportLabel({ reportTime: '10:30', reportTimeLater: null }, weekend)).toBe('10:30 am Sat')
    expect(reportLabel({ reportTime: '10:30', reportTimeLater: null }, { startDate: '2027-03-20', endDate: '2027-03-20' })).toBe('10:30 am')
    expect(reportLabel({ reportTime: null, reportTimeLater: null }, weekend)).toBeNull()
  })
})

it('readLabel is in the time zone given', () => {
  expect(readLabel(new Date('2026-12-28T15:05:00Z'), 'America/New_York')).toBe('Dec 28, 10:05 am EST')
})

describe('standingLabel', () => {
  const going = { standing: 'scheduled' as const, boats: 1, droppedOn: null, cancelled: false, gone: false }
  it("says nothing about a team that's simply going", () => {
    expect(standingLabel(going)).toBeNull()
    expect(isOff(going)).toBe(false)
  })
  it.each([
    [{ boats: 2 }, '2 boats', false],
    [{ standing: 'alternate' as const }, 'Alternate', false],
    [{ standing: 'dropped' as const, droppedOn: '2027-01-05' }, 'Dropped Jan 5', true],
    [{ standing: 'removed' as const }, 'Not scheduled any more', true],
    [{ cancelled: true }, 'Called off', true],
    [{ gone: true }, 'Not on the schedule any more', true],
  ])('%o is %s', (rest, label, off) => {
    expect(standingLabel({ ...going, ...rest })).toBe(label)
    expect(isOff({ ...going, ...rest })).toBe(off)
  })
})

it('links to a tab people can open', () => {
  expect(scheduleUrl('icsa', '12')).toMatch(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+\/htmlview\?gid=12#gid=12$/)
  expect([scheduleName('offshore'), scheduleName('saisa')]).toEqual(['the ICSA schedule', "SAISA's schedule"])
})
