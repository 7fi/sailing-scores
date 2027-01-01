import { describe, expect, it } from 'vitest'
import { parseCsv } from './csv'
import { atWeekend, cleanNotes, parseDates, parseDeadline, parseReport, parseStartTime, seasonOf, unshout, withoutEntryFee } from './text'

describe('parseCsv', () => {
  it('reads quoted cells with commas, quotes and line breaks', () => {
    expect(parseCsv('a,"b, c","say ""hi""\nthere"\r\n,,\r\nlast')).toEqual([['a', 'b, c', 'say "hi"\nthere'], ['', '', ''], ['last']])
  })
})

describe('parseDates', () => {
  it.each([
    ['Jan 16-17', '2027-01-16', '2027-01-17'],
    ['Feb 27 - 28', '2027-02-27', '2027-02-28'],
    ['Feb 28 - Mar 1', '2027-02-28', '2027-03-01'],
    ['October 31-Nov. 1', '2027-10-31', '2027-11-01'],
    ['April 26 -27', '2027-04-26', '2027-04-27'],
    ['Sat, Sept 5', null, null],
    ['Sept. 5', '2027-09-05', '2027-09-05'],
    ['Febuary 6–7', '2027-02-06', '2027-02-07'],
    ['3/6-7', '2027-03-06', '2027-03-07'],
    ['4/29-5/1', '2027-04-29', '2027-05-01'],
    ['1/9/28', '2028-01-09', '2028-01-09'],
    ['Jan 8-9, 2028', '2028-01-08', '2028-01-09'],
    ['Dec 31 - Jan 2', '2027-12-31', '2028-01-02'],
  ])('reads %s', (text, start, end) => {
    expect(parseDates(text, 2027)).toEqual(start && { start, end })
  })

  it.each(['TBD', '', 'Feb 30', 'Mar 7-6', 'Mar 6-30', 'Weekend 4', 'X'])('gives nothing for "%s"', (text) => {
    expect(parseDates(text, 2027)).toBeNull()
  })

  it("puts January on a fall's tab after December", () => {
    const fall = { year: 2027, fall: true }
    expect(parseDates('Jan 2-3', fall)?.start).toBe('2028-01-02')
    expect(parseDates('Nov 6-7', fall)?.start).toBe('2027-11-06')
    expect(parseDates('Jan 2-3', { year: 2027, fall: false })?.start).toBe('2027-01-02')
  })
})

describe('atWeekend', () => {
  it('is for Fridays to Sundays', () => {
    expect(atWeekend({ start: '2027-03-12', end: '2027-03-14' })).toBe(true)
    expect(atWeekend({ start: '2027-03-14', end: '2027-03-15' })).toBe(false)
  })
})

it('seasonOf splits the year in August', () => {
  expect(['2027-01-02', '2027-07-31', '2027-08-01'].map(seasonOf)).toEqual(['s27', 's27', 'f27'])
})

describe('parseDeadline', () => {
  it.each([
    ['1 Month', '2027-03-20', '2027-02-20'],
    ['1 Month', '2027-03-31', '2027-02-28'],
    ['2 Weeks', '2027-02-27', '2027-02-13'],
    ['3 days', '2027-02-27', '2027-02-24'],
    ['8.23', '2027-09-11', '2027-08-23'],
    // Last year's year, copied along with the day.
    ['12/15/2025', '2027-01-16', '2026-12-15'],
    ['Friday', '2027-02-27', null],
    ['', '2027-02-27', null],
  ])('%s before %s', (text, start, deadline) => {
    expect(parseDeadline(text, start)).toBe(deadline)
  })
})

describe('parseReport', () => {
  const weekend = { start: '2027-03-20', end: '2027-03-21' }
  it.each([
    ['9:00 AM', '09:00', '09:00'],
    ['10:30 AM Sat 9:30 AM Sun', '10:30', '09:30'],
    ['Sat- 1030 Sun - 0930', '10:30', '09:30'],
    ['1030/930 AM', '10:30', '09:30'],
    ['11:45 AM 8:00 AM', '11:45', '08:00'],
    ['1:00 Sat/ 9:00 Sun', '13:00', '09:00'],
    ['12 PM', '12:00', '12:00'],
    ['TBD', null, null],
    ['', null, null],
  ])('reads %s', (text, report, reportLater) => {
    expect(parseReport(text, weekend)).toEqual({ report, reportLater })
  })

  it('has one time for a day alone, whatever day it was said to be', () => {
    expect(parseReport('9:30 AM Sat', { start: '2027-03-21', end: '2027-03-21' })).toEqual({ report: '09:30', reportLater: null })
  })
})

it('parseStartTime finds the first race in the notes', () => {
  expect(parseStartTime('FJs. First race at 11:00.')).toBe('11:00')
  expect(parseStartTime('Racing starts at 10am')).toBe('10:00')
  expect(parseStartTime('Start practicing')).toBeNull()
})

describe('cleanNotes', () => {
  it('leaves out names, addresses and phone numbers', () => {
    expect(cleanNotes('Dry suits required. Contact Pat Example at pat@example.edu, (555) 555-0123.', 'FJs')).toBe('Dry suits required.\nFJs')
    expect(cleanNotes('Contact Pat Example, Deadline to apply 2/1/27')).toBe('Deadline to apply 2/1/27')
    expect(cleanNotes('Contact Pat Example')).toBeNull()
    expect(cleanNotes('Contact: Pat Example or Sam Other, 420s')).toBe('420s')
    expect(cleanNotes('Call 555.555.0123')).toBe('Call')
  })
  it('keeps a request to contact the host', () => {
    expect(cleanNotes('Contact the host for housing')).toBe('Contact the host for housing')
  })
  it('is null when nothing is left, and says things once', () => {
    expect(cleanNotes(' ', null, 'pat@example.edu')).toBeNull()
    expect(cleanNotes('420s', '420s')).toBe('420s')
  })
})

it.each([
  ['2 divisions. FJs. Boats/sails provided / no entry fee', '2 divisions. FJs. Boats/sails provided'],
  ['FJs. Boats/sails provided / no entry fee / Housing may be provided', 'FJs. Boats/sails provided / Housing may be provided'],
  ['BYOB - FJ. 2 Div. Entry Fee - Limited boats available for charter', 'BYOB - FJ. 2 Div. Limited boats available for charter'],
  ['18 max berths for Fleet Race Pay Entry Fee', '18 max berths for Fleet Race'],
  ['BYO ILCA Radial. $35 entry Fee. Charters available', 'BYO ILCA Radial. Charters available'],
  ['J/22. $300 entry includes charter boat, entry, and dinner', 'J/22.'],
  ['Max 18 sign ups, see NOR for entry fee, venue, and housing details.', 'Max 18 sign ups, see NOR for venue, and housing details.'],
  ['FJs\nNo entry fee', 'FJs'],
  ['Entry fee', null],
  ['ENTRY BY INVITATION ONLY, 6 Teams - 3 boats per team', 'ENTRY BY INVITATION ONLY, 6 Teams - 3 boats per team'],
  [null, null],
])('withoutEntryFee leaves it out of %j', (notes, left) => {
  expect(withoutEntryFee(notes)).toBe(left)
})

describe('unshout', () => {
  it.each([
    ['THE WEBB/WOOLUM REGATTA', 'The Webb/Woolum Regatta'],
    ['BDC', 'BDC'],
    ['SNETR', 'SNETR'],
    ['SAISA OPEN CHAMPIONSHIP', 'SAISA Open Championship'],
    ['Vietor Trophy', 'Vietor Trophy'],
  ])('%s', (name, quiet) => {
    expect(unshout(name)).toBe(quiet)
  })
})
