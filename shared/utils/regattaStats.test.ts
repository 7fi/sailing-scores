import { describe, expect, it } from 'vitest'
import type { FullScores, RegattaEdition, StandingRow, TeamRacing } from '../types/api'
import { regattaStats, winChance, type StatsInput } from './regattaStats'

const teamOf = (name: string) => ({ slug: name.toLowerCase(), schoolName: name })
const sailorOf = (name: string) => ({ slug: `${name.toLowerCase()}-skipper`, name: `${name} Skipper`, gradYear: 2028 })
const idOf = (name: string) => name.charCodeAt(0)

/** A year of it, by who finished in order. */
const year = (season: string, order: string[]): RegattaEdition => ({
  season, slug: 'it', name: 'It', startDate: `20${season.slice(1)}-10-01`, venue: null, divisionCount: 1, strength: null,
  results: order.map((n, i) => ({ team: teamOf(n), name: n, position: i + 1 })),
})

/** One division: everyone's order in each race ("ABCD"), and the skippers' ratings. */
function fleet(orders: string[], ratings: Record<string, number | null>, more: Partial<StatsInput> & { singlehanded?: boolean } = {}) {
  const boats = [...orders[0]!]
  const points = (b: string) => orders.reduce((sum, o) => sum + o.indexOf(b) + 1, 0)
  const standings = boats
    .map((b): StandingRow => ({ entryId: idOf(b), entryName: b, team: teamOf(b), position: 0, points: points(b), tiebreakNote: null, divisions: {}, ...(more.singlehanded ? { sailor: sailorOf(b) } : {}) }))
    .sort((a, b) => a.points! - b.points!)
    .map((s, i) => ({ ...s, position: i + 1 }))
  const scores: FullScores = {
    races: orders.map((_, i) => ({ id: i + 1, division: 'A', number: i + 1, counted: true })),
    finishes: orders.flatMap((o, i) => [...o].map((b, j) => ({ raceId: i + 1, entryId: idOf(b), place: j + 1, code: null, points: j + 1, explanation: null }))),
    penalties: [],
  }
  const { stats, entries } = regattaStats({
    regatta: { divisionCount: 1, singlehanded: !!more.singlehanded, scoring: 'standard' },
    standings,
    scores,
    racing: null,
    ratings: {
      ratedOn: '2026-09-29',
      helms: orders.flatMap((o, i) => [...o].map((b) => ({ raceId: i + 1, entryId: idOf(b), sailor: sailorOf(b), rating: ratings[b] ?? null }))),
      standIns: new Map(),
      teams: new Map(),
      conferences: new Map(boats.map((b, i) => [idOf(b), i % 2 ? 'MAISA' : 'NEISA'])),
      ...more.ratings,
    },
    earlier: more.earlier ?? [],
  })
  return { stats, entries, expected: (b: string) => entries.find((e) => e.id === idOf(b))!.expected }
}
/** A is the best and H the worst. */
const RATINGS = Object.fromEntries([...'ABCDEFGH'].map((b, i) => [b, 2000 - i * 100]))

describe('winChance', () => {
  it('is 10 to 1 at 400 points', () => {
    expect(winChance(1500, 1500)).toBe(0.5)
    expect(winChance(1900, 1500)).toBeCloseTo(10 / 11)
    expect(winChance(1500, 1900)).toBeCloseTo(1 / 11)
  })
})

describe('regattaStats', () => {
  it('compares places with those the ratings gave', () => {
    // G was expected 7th and wins, B was expected 2nd and is last.
    const { stats, expected } = fleet(['GACDEFHB', 'GACDEFHB', 'AGCDEFHB', 'GACDEFHB'], RATINGS)
    expect([...'ABG'].map(expected)).toEqual([1, 2, 7])
    expect(stats).toMatchObject({ upset: idOf('G'), letdown: idOf('B'), favorite: idOf('A') })
    expect(stats.race).toEqual({ entryId: idOf('G'), race: '1', sailors: [sailorOf('G')], expected: 7, of: 8 })
    // NEISA has G, C, E and H, and MAISA the others.
    expect(stats.conferences.map((c) => [c.name, c.teams, c.average, c.expected])).toEqual([['NEISA', 4, 4, 5.75], ['MAISA', 4, 5, 3.25]])
  })

  it('goes by who sailed each race, not by the best they have', () => {
    const helms = ['ABC', 'ABC', 'ABC', 'ABC'].flatMap((o, i) => [...o].map((b) => ({ raceId: i + 1, entryId: idOf(b), sailor: sailorOf(b), rating: b === 'A' ? (i ? 1000 : 2000) : b === 'B' ? 1600 : 1500 })))
    const { expected } = fleet(['ABC', 'ABC', 'ABC', 'ABC'], {}, { ratings: { ratedOn: '2026-09-29', helms, standIns: new Map(), teams: new Map(), conferences: new Map() } })
    expect([...'ABC'].map(expected)).toEqual([3, 1, 2])
  })

  it('expects nothing when too few of them are rated', () => {
    const { stats, entries } = fleet(['GACDEFHB', 'GACDEFHB', 'GACDEFHB', 'GACDEFHB'], { A: 2000, B: 1900, C: 1800, D: 1700 })
    expect(stats).toMatchObject({ ratedOn: null, upset: null, letdown: null, favorite: null, race: null })
    expect(entries.every((e) => e.expected == null)).toBe(true)
    // What needs no ratings is still there.
    expect(stats.lead).not.toBeNull()
  })

  it('says nothing of an ordinary regatta', () => {
    const { stats } = fleet(['ABCDEFGH', 'BACDEFGH', 'ABCDEFGH', 'BACDEFGH', 'ABDCEFGH'], RATINGS)
    expect(stats).toMatchObject({ upset: null, letdown: null, race: null, comeback: null, title: null, bests: [], since: null })
  })

  it('never points at someone sailing alone who did worse', () => {
    const { stats } = fleet(['GACDEFHB', 'GACDEFHB', 'AGCDEFHB', 'GACDEFHB'], RATINGS, { singlehanded: true })
    expect(stats).toMatchObject({ upset: idOf('G'), letdown: null })
  })

  it('follows the lead', () => {
    // A leads after 1, B after 2 to 4, and A again at the end.
    const { stats } = fleet(['ABCDEFGH', 'BCADEFGH', 'BACDEFGH', 'BACDEFGH', 'ACDEFGHB'], RATINGS)
    expect(stats.lead).toEqual({ margin: 4, from: 5, races: 5, changes: 2 })
  })

  it("doesn't call a tie for the lead a change", () => {
    // B draws level after 2 and A pulls away again.
    const { stats } = fleet(['ABCDEFGH', 'BACDEFGH', 'ABCDEFGH', 'ABCDEFGH'], RATINGS)
    expect(stats.lead).toEqual({ margin: 2, from: 1, races: 4, changes: 0 })
  })

  it('finds who came from furthest back', () => {
    const { stats } = fleet(['ABCDEFGH', 'ABCDEFGH', 'HABCDEFG', 'HABCDEFG', 'HGFEDCBA', 'HEFGDCBA', 'HFEGDCBA', 'HEGFDCBA'], RATINGS)
    expect(stats.comeback).toMatchObject({ entryId: idOf('H'), place: 8, after: 2 })
  })

  it('counts races won, from three on', () => {
    const orders = ['ABCD', 'ACBD', 'BACD', 'ABCD', 'BACD']
    expect(fleet(orders, RATINGS).stats.wins).toEqual([{ entryId: idOf('A'), division: null, won: 3, races: 5, sailors: [sailorOf('A')] }])
    expect(fleet(['ABCD', 'BACD', 'CABD', 'DABC', 'ABCD'], RATINGS).stats.wins).toEqual([])
  })

  it('looks back at the years before', () => {
    const earlier = [year('f25', ['A', 'C', 'D', 'B']), year('f24', ['A', 'D', 'C', 'B']), year('f23', ['C', 'A', 'D', 'B']), year('f22', ['A', 'C', 'B', 'D'])]
    const { stats } = fleet(['ABCD', 'ABCD', 'ABCD', 'ABCD'], RATINGS, { earlier })
    expect(stats.since).toBe('f22')
    expect(stats.title).toEqual({ times: 3, last: 'f25', row: 3 })
    // B had never been better than third, and in that year.
    expect(stats.bests).toEqual([{ entryId: idOf('B'), before: 3, season: 'f22' }])
  })

  it('knows a first title', () => {
    const { stats } = fleet(['ABCD', 'ABCD', 'ABCD', 'ABCD'], RATINGS, { earlier: [year('f25', ['B', 'A']), year('f24', ['B', 'A']), year('f23', ['C', 'A'])] })
    expect(stats.title).toEqual({ times: 0, last: null, row: 1 })
  })

  it('goes by team ratings in team racing', () => {
    const race = (number: number, a: string, b: string, result: 'team1' | 'team2' | null, codes: [string | null, string | null] = [null, null]) =>
      ({ number, round: 0, entryIds: [idOf(a), idOf(b)], result, codes }) as unknown as TeamRacing['races'][number]
    const { stats, entries } = regattaStats({
      regatta: { divisionCount: 1, singlehanded: false, scoring: 'team' },
      standings: [...'DABC'].map((b, i) => ({ entryId: idOf(b), entryName: b, team: teamOf(b), position: i + 1, points: null, tiebreakNote: null, divisions: {} })),
      scores: null,
      racing: {
        rounds: [{ name: 'Round 1', counted: true }],
        penalties: [],
        // D's win over A is the least likely that was sailed: B didn't start against C, and one is still to come.
        races: [race(1, 'A', 'D', 'team2'), race(2, 'A', 'B', 'team1'), race(3, 'B', 'C', 'team2'), race(4, 'A', 'C', 'team2', ['DNS,DNS,DNS', null]), race(5, 'C', 'D', null)],
      },
      ratings: { ratedOn: '2026-04-21', helms: [], standIns: new Map(), teams: new Map([[idOf('A'), 1900], [idOf('B'), 1700], [idOf('C'), 1650], [idOf('D'), 1500]]), conferences: new Map() },
      earlier: [],
    })
    expect(entries.map((e) => e.expected)).toEqual([4, 1, 2, 3])
    expect(stats).toMatchObject({ upset: idOf('D'), letdown: null, lead: null, wins: [], race: null })
    expect(stats.match).toMatchObject({ winner: idOf('D'), loser: idOf('A'), round: 'Round 1' })
    expect(stats.match!.chance).toBeCloseTo(1 / 11)
  })
})
