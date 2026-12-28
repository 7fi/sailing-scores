import { describe, expect, it } from 'vitest'
import type { FullScores, Lineup, RegattaSummary, RpRow, StandingRow, TeamRace, TeamRacing } from '../types/api'
import { followedRegattas, lineups, placing, regattaWhen, sailorRegatta } from './sailorRegatta'
import { homeWeeks } from './weekend'

const team = (slug: string) => ({ slug, schoolName: slug.toUpperCase() })
const row = (entryId: number, slug: string, position: number, points: number, a: [number, number], b: [number, number]): StandingRow => ({
  entryId,
  entryName: slug,
  team: team(slug),
  position,
  points,
  tiebreakNote: null,
  divisions: {
    A: { position: a[0], points: a[1], penaltyPoints: 0, tiebreakNote: null },
    B: { position: b[0], points: b[1], penaltyPoints: 0, tiebreakNote: null },
  },
})
const standings = [
  row(1, 'yale', 1, 10, [1, 4], [2, 6]),
  row(2, 'harvard', 2, 13, [3, 9], [1, 4]),
  row(3, 'brown', 3, 20, [2, 8], [3, 12]),
]
const summary = { divisionCount: 2 } as RegattaSummary
const scores: FullScores = {
  races: [
    { id: 11, division: 'A', number: 1, counted: true },
    { id: 12, division: 'A', number: 2, counted: false },
    { id: 21, division: 'B', number: 1, counted: true },
  ],
  finishes: [
    { raceId: 11, entryId: 2, place: 3, code: null, points: 3, explanation: null },
    { raceId: 12, entryId: 2, place: null, code: 'DNF', points: 4, explanation: 'DNF: fleet + 1 (4)' },
    { raceId: 21, entryId: 2, place: 1, code: null, points: 1, explanation: null },
  ],
  penalties: [],
}
const sailor = (slug: string, gradYear: number | null = null) => ({ slug, name: slug, gradYear })
const rp: RpRow[] = [
  { entryId: 2, division: 'A', role: 'skipper', sailor: sailor('sam'), races: [1] },
  { entryId: 2, division: 'A', role: 'skipper', sailor: sailor('sub'), races: [2] },
  { entryId: 2, division: 'A', role: 'crew', sailor: sailor('cat', 2028), races: [1, 2] },
  { entryId: 2, division: 'B', role: 'skipper', sailor: sailor('bo'), races: [1] },
]

/** "1-2 sam*+cat": races, then who sailed them, with * on the `own` ones. */
const show = (ls: Lineup[]) => ls.map((l) => `${l.races.join(',')} ${l.sailors.map((s) => s.slug + (s.own ? '*' : '')).join('+')}`)

describe('lineups', () => {
  const boat = (...rows: [role: RpRow['role'], slug: string, races: number[]][]): RpRow[] =>
    rows.map(([role, slug, races]) => ({ entryId: 1, division: 'A', role, sailor: sailor(slug), races }))

  it('lists only people who sailed together, own lineup first', () => {
    const urn = boat(['crew', 'nat', [1, 2, 5]], ['crew', 'win', [3, 4]], ['skipper', 'lyd', [1, 2, 5]], ['skipper', 'jac', [3, 4]])
    expect(show(lineups(urn, new Set(['win'])))).toEqual(['3,4 jac+win*', '1,2,5 lyd+nat'])
  })

  it('splits a sailor who had two partners', () => {
    const rows = boat(['skipper', 'sam', [1, 2, 3]], ['crew', 'cat', [1, 2]], ['crew', 'dan', [3]])
    expect(show(lineups(rows, new Set(['sam'])))).toEqual(['1,2 sam*+cat', '3 sam*+dan'])
  })

  it('splits a pair who swapped roles', () => {
    const rows = boat(['skipper', 'sam', [1]], ['crew', 'sam', [2]], ['crew', 'cat', [1]], ['skipper', 'cat', [2]])
    expect(show(lineups(rows, new Set(['sam'])))).toEqual(['1 sam*+cat', '2 cat+sam*'])
  })

  it('keeps one lineup when nobody changed', () => {
    expect(show(lineups(boat(['crew', 'cat', [1, 2]], ['skipper', 'sam', [1, 2]]), new Set(['cat'])))).toEqual(['1,2 sam+cat*'])
  })
})

describe('placing', () => {
  it('finds the teams just ahead and behind, and the points between', () => {
    expect(placing(standings, 2, (s) => s)).toMatchObject({
      position: 2,
      points: 13,
      of: 3,
      ahead: { team: team('yale'), points: 10, gap: 3 },
      behind: { team: team('brown'), points: 20, gap: 7 },
    })
  })

  it('ranks by the division asked for', () => {
    const a = placing(standings, 2, (s) => s.divisions.A)!
    expect(a.position).toBe(3)
    expect(a.ahead).toMatchObject({ team: team('brown'), gap: 1 })
    expect(a.behind).toBeNull()
  })
})

describe('sailorRegatta', () => {
  const base = { teamSlugs: ['harvard'], summary, standings, scores, rp, when: 'This weekend' }

  it("tells the sailor's boat: who with, races aboard, and both standings", () => {
    const out = sailorRegatta({ ...base, slug: 'sam' })!
    expect(out.posted).toBe(true)
    expect(out.standing?.position).toBe(2)
    expect(out.boats).toHaveLength(1)
    const [boat] = out.boats
    expect(show(boat!.lineups)).toEqual(['1 sam*+cat', '2 sub+cat'])
    expect(boat!.races).toEqual([
      { number: 1, points: 3, code: null, counted: true, aboard: true },
      { number: 2, points: 4, code: 'DNF', counted: false, aboard: false },
    ])
    expect(boat!.standing?.position).toBe(3)
  })

  it('folds a sailor who swapped roles into one boat per division', () => {
    const swapped: RpRow[] = [...rp, { entryId: 2, division: 'A', role: 'crew', sailor: sailor('sam'), races: [2] }]
    const out = sailorRegatta({ ...base, rp: swapped, slug: 'sam' })!
    expect(out.boats).toHaveLength(1)
    expect(out.boats[0]!.lineups.map((l) => l.sailors.find((s) => s.own)?.role)).toEqual(['skipper', 'crew'])
    expect(out.boats[0]!.races.every((r) => r.aboard)).toBe(true)
  })

  it('shows a team entry with no sailors posted yet', () => {
    const out = sailorRegatta({ ...base, slug: 'new', rp: [] })!
    expect(out).toMatchObject({ posted: false, boats: [], team: team('harvard'), teamEntries: 1 })
    expect(out.standing?.position).toBe(2)
  })

  it("skips a regatta where the team posted sailors and this one isn't among them", () => {
    expect(sailorRegatta({ ...base, slug: 'new' })).toBeNull()
  })

  it("skips a regatta the sailor's team isn't in", () => {
    expect(sailorRegatta({ ...base, slug: 'new', rp: [], teamSlugs: ['mit'] })).toBeNull()
  })
})

describe('followedRegattas', () => {
  const data = { summary, standings, scores, rp, when: null }
  const following = (...slugs: string[]) => followedRegattas(new Set(slugs), data)

  it('puts followed boatmates in one boat, and marks them', () => {
    const [entry, ...others] = following('cat', 'sam')
    expect(others).toEqual([])
    expect(entry!.boats).toHaveLength(1)
    expect(show(entry!.boats[0]!.lineups)).toEqual(['1 sam*+cat*', '2 sub+cat*'])
  })

  it('counts a race as sailed when any of them was aboard', () => {
    expect(following('sam')[0]!.boats[0]!.races.map((r) => r.aboard)).toEqual([true, false])
    expect(following('sam', 'cat')[0]!.boats[0]!.races.map((r) => r.aboard)).toEqual([true, true])
  })

  it("puts one team's divisions on one card, in order", () => {
    const [entry, ...others] = following('bo', 'sam')
    expect(others).toEqual([])
    expect(entry!.boats.map((b) => b.division)).toEqual(['A', 'B'])
  })

  it('gives each entry its own, best placed first', () => {
    const more = [...rp, { entryId: 1, division: 'A' as const, role: 'skipper' as const, sailor: sailor('yara'), races: [1] }]
    expect(followedRegattas(new Set(['sam', 'yara']), { ...data, rp: more }).map((r) => r.team.slug)).toEqual(['yale', 'harvard'])
  })

  it('leaves out regattas without any of them', () => {
    expect(following('nobody')).toEqual([])
  })
})

describe('a singlehanded regatta', () => {
  const boat = (entryId: number, name: string, position: number | null, points: number | null, whose: string | null): StandingRow => ({
    entryId,
    entryName: name,
    team: team('harvard'),
    sailor: whose ? sailor(whose) : null,
    position,
    points,
    tiebreakNote: null,
    divisions: {},
  })
  const nobodyRaced = { races: [], finishes: [], penalties: [] }
  const base = { teamSlugs: ['harvard'], summary: { divisionCount: 1, singlehanded: true } as RegattaSummary, scores: nobodyRaced, rp: [], when: null }
  const before = [boat(1, 'Harvard 1', null, null, 'ann'), boat(2, 'Harvard 2', null, null, null)]

  it('knows whose boat it is before the first race', () => {
    const out = sailorRegatta({ ...base, standings: before, slug: 'ann' })!
    expect(out).toMatchObject({ posted: true, entryName: 'Harvard 1', teamEntries: 2 })
    expect(show(out.boats[0]!.lineups)).toEqual([' ann*'])
    expect(followedRegattas(new Set(['ann', 'bob']), { ...base, standings: before }).map((r) => r.entryName)).toEqual(['Harvard 1'])
  })

  it('may still be for a teammate while a boat of theirs has no name', () => {
    expect(sailorRegatta({ ...base, standings: before, slug: 'bob' })).toMatchObject({ posted: false, boats: [] })
    expect(sailorRegatta({ ...base, standings: [before[0]!, boat(2, 'Harvard 2', null, null, 'cy')], slug: 'bob' })).toBeNull()
  })

  it('compares sailors, and has no place in a division', () => {
    const standings = [boat(1, 'Harvard 1', 2, 9, 'ann'), boat(2, 'Harvard 2', 1, 5, 'cy')]
    const rp: RpRow[] = [{ entryId: 1, division: 'A', role: 'skipper', sailor: sailor('ann'), races: [1, 2] }]
    const out = sailorRegatta({ ...base, standings, rp, slug: 'ann' })!
    expect(out.boats[0]!.standing).toBeNull()
    expect(out.standing).toMatchObject({ position: 2, ahead: { sailor: { slug: 'cy' }, gap: 4 } })
  })
})

describe('team racing', () => {
  const race = (number: number, round: number, entryIds: [number, number], result: TeamRace['result']): TeamRace => ({
    number, round, entryIds, result, places: result ? ['1-2-6', '3-4-5'] : [null, null], codes: [null, null],
  })
  const teamRacing: TeamRacing = {
    rounds: [{ name: 'Round 1', counted: true }, { name: 'Sail off', counted: false }],
    races: [race(1, 0, [2, 1], 'team1'), race(2, 0, [3, 2], 'team1'), race(3, 0, [1, 3], 'team1'), race(4, 1, [2, 1], 'team1'), race(5, 1, [2, 3], null)],
    penalties: [],
  }
  const ranked = standings.map((s) => ({ ...s, points: null, divisions: {}, record: { wins: 1, losses: 1, ties: 0 } }))
  const crews: RpRow[] = [
    { entryId: 2, division: 'A', role: 'skipper', sailor: sailor('sam'), races: [1] },
    { entryId: 2, division: 'A', role: 'crew', sailor: sailor('cat'), races: [1] },
    { entryId: 2, division: 'B', role: 'skipper', sailor: sailor('bo'), races: [1, 4] },
    { entryId: 2, division: 'C', role: 'skipper', sailor: sailor('sam'), races: [2, 4] },
    { entryId: 2, division: 'C', role: 'crew', sailor: sailor('cat'), races: [2, 4] },
  ]
  const base = { teamSlugs: ['harvard'], summary, standings: ranked, scores: { races: [], finishes: [], penalties: [] }, teamRacing, rp: crews, when: null }

  it("tells the pairs a sailor was in and the team's races, whichever boat they had", () => {
    const out = sailorRegatta({ ...base, slug: 'sam' })!
    expect(out.boats).toEqual([])
    expect(out.standing).toEqual({ position: 2, points: null, of: 3, ahead: null, behind: null })
    expect(show(out.teamRacing!.lineups)).toEqual(['1,2,4 sam*+cat'])
    expect(out.teamRacing!.races.map((r) => [r.number, r.opponent.team.slug, r.result, r.places, r.aboard, r.counted])).toEqual([
      [1, 'yale', 'win', '1-2-6', true, true],
      [2, 'brown', 'loss', '3-4-5', true, true],
      [4, 'yale', 'win', '1-2-6', true, false],
      [5, 'brown', null, null, false, false],
    ])
  })

  it('counts the races they sailed towards their record, but not sail-offs', () => {
    expect(sailorRegatta({ ...base, slug: 'sam' })!.teamRacing!.ownRecord).toEqual({ wins: 1, losses: 1, ties: 0 })
    expect(sailorRegatta({ ...base, slug: 'bo' })!.teamRacing!.ownRecord).toEqual({ wins: 1, losses: 0, ties: 0 })
  })

  it('stands a team with no sailors posted by its place', () => {
    const out = sailorRegatta({ ...base, slug: 'new', rp: [] })!
    expect(out).toMatchObject({ posted: false, standing: { position: 2, points: null, of: 3 } })
  })
})

describe('regattaWhen', () => {
  const weeks = homeWeeks('2026-10-31')
  const on = (startDate: string, endDate: string, status: RegattaSummary['status'] = 'final') => regattaWhen({ startDate, endDate, status }, weeks)

  it('names the weekend, unless it is being sailed', () => {
    expect(on('2026-10-31', '2026-11-01')).toBe('This weekend')
    expect(on('2026-11-07', '2026-11-08')).toBe('Next weekend')
    expect(on('2026-10-24', '2026-10-25')).toBeNull()
    expect(on('2026-10-31', '2026-11-01', 'in_progress')).toBe('Racing now')
  })
})
