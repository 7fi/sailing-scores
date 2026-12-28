import ICAL from 'ical.js'
import { describe, expect, it } from 'vitest'
import { icsCalendar, type CalendarEntry } from './ics'

const entry = (over: Partial<CalendarEntry> = {}): CalendarEntry => ({
  uid: 'hub-event-1@sailing-scores',
  changed: new Date('2026-12-28T15:04:05Z'),
  title: 'Practice',
  when: { start: new Date('2027-03-12T20:30:00Z'), end: new Date('2027-03-12T23:00:00Z') },
  location: null,
  position: null,
  about: '',
  url: 'https://scores.example/hub/northeastern/events/1',
  status: 'on',
  ...over,
})
const write = (...entries: CalendarEntry[]) => icsCalendar({ name: 'Northeastern sailing', about: 'Practices', entries })
/** As a calendar program reads it. */
const read = (ics: string) => new ICAL.Component(ICAL.parse(ics)).getAllSubcomponents('vevent').map((c) => new ICAL.Event(c))
const one = (over: Partial<CalendarEntry>) => read(write(entry(over)))[0]!

describe('icsCalendar', () => {
  it('writes a calendar that programs can read, even an empty one', () => {
    const calendar = new ICAL.Component(ICAL.parse(write()))
    expect(calendar.getFirstPropertyValue('version')).toBe('2.0')
    expect(calendar.getFirstPropertyValue('x-wr-calname')).toBe('Northeastern sailing')
    expect(calendar.getAllSubcomponents('vevent')).toEqual([])
  })

  it('ends every line with CRLF and keeps them to 75 bytes, without cutting a character in two', () => {
    const title = 'Zoë’s ⛵ practice für alle – '.repeat(12)
    const ics = write(entry({ title, about: 'é'.repeat(400) }))
    expect(ics.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/)
    for (const line of ics.split('\r\n')) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75)
    expect(ics).not.toContain('\uFFFD')
    expect(read(ics)[0]!.summary).toBe(title)
    expect(read(ics)[0]!.description).toBe('é'.repeat(400))
  })

  it('escapes what people type', () => {
    const typed = 'Bring: lifejackets, gloves; "spray tops" \\ boots\nBEGIN:VEVENT\r\nSUMMARY:Not an event\n\nEnd'
    const events = read(write(entry({ title: 'A; B, C\\n', about: typed, location: 'Dock 3, east; gate' })))
    expect(events).toHaveLength(1)
    expect(events[0]!.summary).toBe('A; B, C\\n')
    expect(events[0]!.description).toBe(typed.replace('\r\n', '\n'))
    expect(events[0]!.location).toBe('Dock 3, east; gate')
  })

  it('gives moments in UTC', () => {
    const e = one({})
    expect(e.startDate.toJSDate().toISOString()).toBe('2027-03-12T20:30:00.000Z')
    expect(e.endDate.toJSDate().toISOString()).toBe('2027-03-12T23:00:00.000Z')
    expect(e.startDate.isDate).toBe(false)
  })

  it('ends whole days on the day after the last, across months, years and clock changes', () => {
    const days = (start: string, end: string) => {
      const e = one({ when: { start, end } })
      expect(e.startDate.isDate && e.endDate.isDate).toBe(true)
      return [e.startDate.toString(), e.endDate.toString(), e.duration.toSeconds() / 86_400]
    }
    expect(days('2027-03-13', '2027-03-14')).toEqual(['2027-03-13', '2027-03-15', 2])
    expect(days('2027-11-06', '2027-11-07')).toEqual(['2027-11-06', '2027-11-08', 2])
    expect(days('2027-02-28', '2027-02-28')).toEqual(['2027-02-28', '2027-03-01', 1])
    expect(days('2026-12-31', '2027-01-02')).toEqual(['2026-12-31', '2027-01-03', 3])
  })

  it('counts up when something changes, and says what is called off', () => {
    const [before, after] = [one({}), one({ changed: new Date('2026-12-28T15:04:06Z'), status: 'off' })]
    expect(after.uid).toBe(before.uid)
    expect(after.sequence).toBeGreaterThan(before.sequence)
    expect(after.sequence).toBeLessThan(2 ** 31)
    expect(after.component.getFirstPropertyValue('status')).toBe('CANCELLED')
    expect(before.component.getFirstPropertyValue('status')).toBe('CONFIRMED')
    expect(String(after.component.getFirstPropertyValue('last-modified'))).toBe('2026-12-28T15:04:06Z')
  })

  it('is the same every time nothing has changed', () => {
    expect(write(entry())).toBe(write(entry()))
  })
})
