import { describe, expect, it } from 'vitest'
import { finishPlaces, sailorHighlights } from './sailorHighlights'
import type { StatRace } from './sailorStats'

const race = (regattaId: number, r: Partial<StatRace> = {}): StatRace => ({
  raceId: 1,
  regattaId,
  regatta: { season: 'f25', slug: `r${regattaId}`, name: `Regatta ${regattaId}`, startDate: '2025-10-04' },
  kind: 'fleet',
  season: 'f25',
  role: 'skipper',
  division: 'A',
  venue: null,
  wind: null,
  partners: [],
  opponent: null,
  fleet: 11,
  place: 1,
  code: null,
  points: r.place ?? null,
  ...r,
})
/** Races at one regatta, by their places; a letter code for a race without. */
const at = (regattaId: number, places: (number | NonNullable<StatRace['code']>)[], r: Partial<StatRace> = {}) =>
  places.map((p) => race(regattaId, typeof p === 'number' ? { place: p, points: p, ...r } : { place: null, code: p, points: 12, ...r }))
const team = (regattaId: number, results: string) =>
  [...results].map((x) => race(regattaId, { kind: 'team', division: null, fleet: 6, place: null, points: null, outcome: x === 'W' ? 'win' : x === 'L' ? 'loss' : 'tie' }))

describe('sailorHighlights', () => {
  it('says nothing without races, or with too few', () => {
    const nothing = { best: null, wins: null, run: null, usual: null, bounce: null, thirds: null }
    expect(sailorHighlights([])).toEqual(nothing)
    expect(sailorHighlights(at(1, [5, 6, 1, 7]))).toEqual(nothing)
  })

  it('has the best regatta of those with enough races, the later of two as good', () => {
    const { best } = sailorHighlights([...at(1, [1, 1, 1]), ...at(2, [2, 3, 2, 3]), ...at(3, [2, 3, 2, 3]), ...at(4, [5, 5, 5, 5])])
    expect(best).toMatchObject({ regatta: { slug: 'r3' }, tally: { races: 4, place: 2.5 } })
  })

  it('compares regattas by the boats beaten, not the place', () => {
    const { best } = sailorHighlights([...at(1, [2, 2, 2, 2], { fleet: 3 }), ...at(2, [4, 4, 4, 4], { fleet: 21 })])
    expect(best!.regatta.slug).toBe('r2')
  })

  it('has the most races won at one regatta', () => {
    expect(sailorHighlights([...at(1, [1, 4, 1, 1]), ...at(2, [1, 1, 5, 'DNS'])]).wins).toMatchObject({ regatta: { slug: 'r1' }, won: 3, races: 4 })
    expect(sailorHighlights([...at(1, [1, 4]), ...at(2, [1, 5])]).wins).toBeNull()
  })

  it('has the longest run in the top three, across regattas and past races not started', () => {
    const { run } = sailorHighlights([...at(1, [1, 4, 2, 3]), ...at(2, ['DNS', 1, 3, 'OCS', 1, 2])])
    expect(run).toMatchObject({ races: 4, from: { slug: 'r1' }, to: { slug: 'r2' } })
  })

  it("doesn't join races around one that isn't picked", () => {
    const all = [...at(1, [1, 1]), ...at(2, [1], { wind: 'heavy' }), ...at(3, [1, 1])]
    const picked = all.filter((r) => r.wind == null)
    expect(sailorHighlights(all).run).toMatchObject({ races: 5 })
    expect(sailorHighlights(all, picked).run).toBeNull()
  })

  it('has the middle half of the places, with a penalty behind everyone', () => {
    expect(sailorHighlights(at(1, [1, 2, 3, 4, 5, 6, 7, 8, 9])).usual).toBeNull()
    expect(sailorHighlights(at(1, [1, 2, 3, 4, 5, 6, 7, 8, 9])).bounce).toBeNull()
    expect(sailorHighlights(at(1, [9, 2, 3, 4, 5, 6, 7, 8, 1, 'OCS', 'DNS', 10, 11])).usual).toEqual({ from: 3, to: 10 })
  })

  it('counts races after one in the back half, at the same regatta', () => {
    // Every other race is good, so all that follow a bad one are, but for the first of the second regatta.
    const { bounce } = sailorHighlights([...at(1, [9, 2, 9, 2, 9, 2, 9, 2, 9, 2, 9]), ...at(2, [2, 'DSQ', 3, 9, 'DNS', 8, 1, 9, 1, 9, 6])])
    // The last race of the first regatta was a bad one too, with none after it.
    expect(bounce).toEqual({ bad: 11, next: 10, good: 9 })
  })

  it('compares the first and last third of a regatta', () => {
    const { thirds } = sailorHighlights([...at(1, [8, 6, 1, 1, 4, 2]), ...at(2, [8, 6, 1, 1, 1, 4, 2]), ...at(3, [8, 6, 1, 1, 4, 2]), ...at(4, [11, 11, 1])])
    expect(thirds).toEqual({ regattas: 3, first: 7, last: 3 })
    expect(sailorHighlights([...at(1, [8, 6, 1, 1, 4, 2]), ...at(2, [8, 6, 1, 1, 4, 2])]).thirds).toBeNull()
  })

  it('is about winning in team racing', () => {
    const h = sailorHighlights([...team(1, 'WWLWW'), ...team(2, 'WWWLLWLWLWLWLWLWLW'), ...team(3, 'LLLL')])
    expect(h.best).toMatchObject({ regatta: { slug: 'r1' }, tally: { record: { wins: 4, losses: 1, ties: 0 } } })
    expect(h.wins).toMatchObject({ regatta: { slug: 'r2' }, won: 10, races: 18 })
    expect(h.run).toMatchObject({ races: 5, from: { slug: 'r1' }, to: { slug: 'r2' } })
    expect(h.bounce).toEqual({ bad: 13, next: 12, good: 8 })
    expect([h.usual, h.thirds]).toEqual([null, null])
    // The same regatta isn't named twice.
    expect(sailorHighlights([...team(1, 'WWLWW'), ...team(2, 'WLLL')]).wins).toBeNull()
  })
})

describe('finishPlaces', () => {
  it('counts races in each place as far as the fleet goes, and those with none', () => {
    expect(finishPlaces(at(1, [1, 1, 3, 'OCS', 'DNF', 'DNS', 'RDG'], { fleet: 5 }))).toEqual({ places: [2, 0, 1, 0, 0], none: 2 })
    expect(finishPlaces([...at(1, [1], { fleet: 4 }), ...at(2, [9], { fleet: 10 })])).toEqual({ places: [1, 0, 0, 0, 0, 0, 0, 0, 1], none: 0 })
  })

  it('has none for team racing, or without races', () => {
    expect(finishPlaces(team(1, 'WL'))).toBeNull()
    expect(finishPlaces(at(1, ['DNS']))).toBeNull()
  })
})
