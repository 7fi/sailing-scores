import { describe, expect, it } from 'vitest'
import { headToHead, racesTogether, whoWasAhead, type HeadRace, type HeadSide } from './headToHead'
import type { StatRace } from './sailorStats'

const boat = (place: number | null, code: HeadSide['code'] = null, more: Partial<HeadSide> = {}): HeadSide => ({
  role: 'skipper',
  division: 'A',
  place,
  code,
  points: place ?? 19,
  ...more,
})
const race = (a: HeadSide, b: HeadSide, more: Partial<HeadRace> = {}): HeadRace => ({
  regatta: { id: 1, season: 'f25', slug: 'moody', name: 'Moody', startDate: '2025-09-20' },
  kind: 'fleet',
  fleet: 18,
  a,
  b,
  outcome: null,
  ...more,
})

describe('whoWasAhead', () => {
  it('is whoever finished first', () => {
    expect(whoWasAhead(race(boat(2), boat(5)))).toBe('a')
    expect(whoWasAhead(race(boat(7), boat(5)))).toBe('b')
  })

  it('puts a boat that finished ahead of one that was penalized or did not', () => {
    expect(whoWasAhead(race(boat(18), boat(null, 'OCS')))).toBe('a')
    expect(whoWasAhead(race(boat(null, 'DNF'), boat(18)))).toBe('b')
    expect(whoWasAhead(race(boat(null, 'DSQ'), boat(null, 'OCS')))).toBe('even')
  })

  it("doesn't say when one didn't start or was given redress", () => {
    expect(whoWasAhead(race(boat(null, 'DNS'), boat(3)))).toBeNull()
    expect(whoWasAhead(race(boat(1), boat(null, 'RDG')))).toBeNull()
  })

  it('goes by the teams in team racing', () => {
    const teams = (outcome: HeadRace['outcome']) => whoWasAhead(race(boat(null), boat(null), { kind: 'team', outcome }))
    expect([teams('win'), teams('loss'), teams('tie')]).toEqual(['a', 'b', 'even'])
  })
})

describe('headToHead', () => {
  const later = { id: 2, season: 's26', slug: 'truxtun', name: 'Truxtun', startDate: '2026-03-01' }
  const { records, meetings } = headToHead([
    race(boat(1), boat(3)),
    race(boat(6), boat(4)),
    race(boat(2), boat(null, 'DNS')),
    race(boat(3), boat(9, null, { role: 'crew', division: 'B' }), { regatta: later }),
    race(boat(null), boat(null), { kind: 'team', outcome: 'loss', regatta: { ...later, id: 3, name: 'Fowle' } }),
  ])

  it('counts races for each kind of racing, and how each did in those', () => {
    expect(records.map(({ tallies: _t, ...r }) => r)).toEqual([
      { kind: 'fleet', races: 3, a: 2, b: 1, even: 0, leftOut: 1 },
      { kind: 'team', races: 1, a: 0, b: 1, even: 0, leftOut: 0 },
    ])
    expect(records[0]!.tallies.a!.place).toBeCloseTo((1 + 6 + 3) / 3)
    expect(records[0]!.tallies.b!.place).toBeCloseTo((3 + 4 + 9) / 3)
    expect(records[1]!.tallies.b!.record).toEqual({ wins: 1, losses: 0, ties: 0 })
  })

  it('lists regattas newest first, with what each sailed', () => {
    expect(meetings.map((m) => [m.regatta.name, m.races, m.a, m.b])).toEqual([
      ['Fowle', 1, 0, 1],
      ['Truxtun', 1, 1, 0],
      ['Moody', 3, 1, 1],
    ])
    expect(meetings[1]!.boats).toEqual({ a: { roles: ['skipper'], divisions: ['A'] }, b: { roles: ['crew'], divisions: ['B'] } })
  })

  it('is empty for two who never met', () => {
    expect(headToHead([])).toEqual({ records: [], meetings: [] })
  })
})

describe('racesTogether', () => {
  it('has the races in one boat, by kind of racing', () => {
    const one = (more: Partial<StatRace>): StatRace => ({
      raceId: 1, regattaId: 1, regatta: { season: 'f25', slug: 'moody', name: 'Moody', startDate: '2025-10-04' },
      kind: 'fleet', season: 'f25', role: 'skipper', division: 'A', boat: null, venue: null, wind: null, opponent: null,
      partners: [{ slug: 'ben', name: 'Ben' }], fleet: 11, place: 6, code: null, points: 6, ...more,
    })
    const races = [one({}), one({ season: 's26' }), one({ partners: [] }), one({ kind: 'team', outcome: 'win', place: null, points: null })]
    expect(racesTogether(races, 'ben').map((t) => [t.kind, t.tally.races, t.tally.share, t.seasons])).toEqual([
      ['fleet', 2, 0.5, ['f25', 's26']],
      ['team', 1, 1, ['f25']],
    ])
    expect(racesTogether(races, 'cat')).toEqual([])
  })
})
