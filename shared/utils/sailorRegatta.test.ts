import { describe, expect, it } from 'vitest'
import type { FullScores, RegattaSummary, RpRow, StandingRow } from '../types/api'
import { placing, sailorRegatta } from './sailorRegatta'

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

  it("tells the sailor's boat: boatmates, races aboard, and both standings", () => {
    const out = sailorRegatta({ ...base, slug: 'sam' })!
    expect(out.posted).toBe(true)
    expect(out.standing?.position).toBe(2)
    expect(out.boats).toHaveLength(1)
    const [boat] = out.boats
    expect(boat!.boatmates.map((m) => m.slug)).toEqual(['sub', 'cat'])
    expect(boat!.races).toEqual([
      { number: 1, points: 3, code: null, counted: true, aboard: true },
      { number: 2, points: 4, code: 'DNF', counted: false, aboard: false },
    ])
    expect(boat!.standing?.position).toBe(3)
    expect(boat!.roles).toEqual([{ role: 'skipper', races: [1] }])
  })

  it('folds a sailor who swapped roles into one boat per division', () => {
    const swapped: RpRow[] = [...rp, { entryId: 2, division: 'A', role: 'crew', sailor: sailor('sam'), races: [2] }]
    const out = sailorRegatta({ ...base, rp: swapped, slug: 'sam' })!
    expect(out.boats).toHaveLength(1)
    expect(out.boats[0]!.roles).toEqual([
      { role: 'skipper', races: [1] },
      { role: 'crew', races: [2] },
    ])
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
