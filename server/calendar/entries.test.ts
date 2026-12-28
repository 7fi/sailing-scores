import { describe, expect, it } from 'vitest'
import type { RegattaSummary } from '../../shared/types/api'
import type { HubEvent } from '../../shared/types/hub'
import type { TeamStanding } from '../../shared/types/schedule'
import { hubEntry, publicEntry } from './entries'

const NY = 'America/New_York'
const context = { site: 'https://scores.example', team: null }
const changed = new Date('2026-12-28T12:00:00Z')

const practice = (over: Partial<HubEvent> = {}) =>
  ({
    id: 7, kind: 'practice', title: 'Practice', startDate: '2027-03-12', endDate: '2027-03-12', startTime: '15:30', endTime: '18:00', location: 'Boathouse',
    regatta: null, standing: null, everyone: true, rosterCount: 0, onRoster: true, asksRsvp: false, ...over,
  }) as HubEvent
const regatta = (over: Partial<RegattaSummary> = {}) =>
  ({
    id: 3, slug: 'snetr', season: 's27', name: 'SNETR', startDate: '2027-03-20', endDate: '2027-03-21', status: 'scheduled',
    venue: { slug: 'mystic', name: 'Mystic Lake', latitude: 42.4, longitude: -71.1 }, ...over,
  }) as RegattaSummary
const standing = (over: Partial<TeamStanding> = {}): TeamStanding => ({
  standing: 'scheduled', boats: 1, waiting: 0, droppedOn: null, dropDeadline: null, cancelled: false, gone: false,
  reportTime: '10:30', reportTimeLater: '09:30', startTime: null, ...over,
})
const hub = (e: HubEvent, notes: string | null = null, zone = NY) => hubEntry(e, { notes, changed }, 'northeastern', zone, context)
const times = (e: HubEvent, zone = NY) => {
  const { start, end } = hub(e, null, zone).when
  return [start, end].map((t) => (t instanceof Date ? t.toISOString() : t))
}

describe('hubEntry', () => {
  it("puts a practice at the team's own time, also around clock changes", () => {
    expect(times(practice())).toEqual(['2027-03-12T20:30:00.000Z', '2027-03-12T23:00:00.000Z'])
    expect(times(practice({ startDate: '2027-03-14', endDate: '2027-03-14' }))).toEqual(['2027-03-14T19:30:00.000Z', '2027-03-14T22:00:00.000Z'])
    expect(times(practice({ startDate: '2027-11-07', endDate: '2027-11-07' }))).toEqual(['2027-11-07T20:30:00.000Z', '2027-11-07T23:00:00.000Z'])
    expect(times(practice(), 'America/Los_Angeles')).toEqual(['2027-03-12T23:30:00.000Z', '2027-03-13T02:00:00.000Z'])
  })

  it('takes whole days without a time, or over several days without an end', () => {
    expect(times(practice({ startTime: null, endTime: null }))).toEqual(['2027-03-12', '2027-03-12'])
    expect(times(practice({ endTime: null }))).toEqual(['2027-03-12T20:30:00.000Z', null])
    const trip = practice({ kind: 'travel', title: 'Drive to Annapolis', endDate: '2027-03-14', endTime: null })
    expect(times(trip)).toEqual(['2027-03-12', '2027-03-14'])
    expect(hub(trip).title).toBe('Drive to Annapolis (from 3:30 pm)')
    expect(times({ ...trip, endTime: '20:00' })).toEqual(['2027-03-12T20:30:00.000Z', '2027-03-15T00:00:00.000Z'])
  })

  it('links to the event, to answer it if it asks', () => {
    expect(hub(practice(), 'Spray tops').about).toBe('Spray tops\nhttps://scores.example/hub/northeastern/events/7')
    expect(hub(practice({ asksRsvp: true })).about).toBe("Say if you're going: https://scores.example/hub/northeastern/events/7")
  })

  it("doesn't make someone look busy during what they aren't going to", () => {
    expect(hub(practice({ asksRsvp: true, answer: null })).status).toBe('on')
    expect(hub(practice({ asksRsvp: true, answer: 'going' })).status).toBe('on')
    expect(hub(practice({ asksRsvp: true, answer: 'maybe' })).status).toBe('maybe')
    expect(hub(practice({ asksRsvp: true, answer: 'not_going' })).status).toBe('maybe')
  })

  it('counts someone in the lineup as going, and says where they are', () => {
    const entry = hub(practice({ kind: 'regatta', title: 'SNETR', regatta: regatta(), standing: standing(), startTime: null, endTime: null, location: null, everyone: false, onRoster: false, place: 'A skipper' }))
    expect(entry.status).toBe('on')
    expect(entry.about).toContain("You're in the lineup: A skipper")
    expect(entry.about).not.toContain("hasn't been picked")
  })

  it('says when to be at a regatta: where the team meets, else when to report', () => {
    const event = practice({ kind: 'regatta', regatta: regatta(), standing: standing(), startTime: null, endTime: null, location: null })
    expect(hub(event)).toMatchObject({ title: 'SNETR (report 10:30 am)', when: { start: '2027-03-20', end: '2027-03-21' }, location: 'Mystic Lake', status: 'on' })
    expect(hub(event).about).toContain('Report 10:30 am Sat, 9:30 am Sun, local time')
    const meeting = hub({ ...event, startTime: '07:00', location: 'Ruggles Station' })
    expect(meeting.title).toBe('SNETR (meet 7 am)')
    expect(meeting.about).toContain('Meet 7 am at Ruggles Station\nReport 10:30 am Sat')
    expect(hub({ ...event, standing: null }).about).toContain("When to report isn't known yet")
  })

  it("is only maybe until the roster is picked, and off when it's called off or the team has dropped out", () => {
    const event = practice({ kind: 'regatta', regatta: regatta(), standing: standing(), startTime: null, endTime: null, location: null, everyone: false, onRoster: false })
    expect(hub(event)).toMatchObject({ status: 'maybe' })
    expect(hub(event).about).toContain("Who's going hasn't been picked yet")
    expect(hub({ ...event, regatta: regatta({ status: 'final' }) }).about).not.toContain('picked')
    expect(hub({ ...event, standing: standing({ cancelled: true }) })).toMatchObject({ title: 'Called off: SNETR', status: 'off' })
    expect(hub({ ...event, standing: standing({ standing: 'dropped', droppedOn: '2027-02-01' }) })).toMatchObject({ title: 'Dropped Feb 1: SNETR', status: 'off' })
  })

  it('says which team, for someone with several', () => {
    expect(hubEntry(practice(), { notes: null, changed }, 'brown', NY, { ...context, team: 'Brown' }).title).toBe('Brown: Practice')
  })
})

describe('publicEntry', () => {
  it("has the regatta and its public page, and doesn't take up anyone's day", () => {
    const entry = publicEntry(regatta(), standing(), changed, context)
    expect(entry).toMatchObject({ uid: 'regatta-3@sailing-scores', title: 'SNETR (report 10:30 am)', url: 'https://scores.example/s27/snetr', status: 'maybe' })
  })
})
