import { describe, expect, it } from 'vitest'
import type { RegattaType } from '../../shared/types/api'
import { canExpect, chancesOf, expectedPlaces, isForecast, likelyRatings, type Boat, type Field, type Known, type Sent, type Squad } from './model'

/** Teams go by number. `boats: [1, 1, 2]` is two boats of team 1's and one of team 2's. */
const field = (boats: number[], more: Partial<Field> = {}): Field => ({
  name: 'Fall Open',
  type: 'fundamental',
  boats: boats.map((teamId, i): Boat => ({ teamId, boat: boats.slice(0, i + 1).filter((t) => t === teamId).length })),
  ...more,
})
/** A team whose sailors come in twos, each worse than the last: 100, 100, 0, 0, −100, −100. */
const squad = (more: Partial<Squad> = {}): Squad => ({ team: 0, skipper: [100, 100, 0, 0, -100, -100], crew: [10, 10, 0, 0, -10, -10], ...more })
const known = (more: Partial<Known> & Pick<Known, 'field'>): Known => {
  const teams = [...new Set([...more.field.boats, ...(more.others ?? []).flatMap((o) => o.boats)].map((b) => b.teamId))]
  return {
    teamRacing: false,
    others: [],
    fleetRatings: new Map(teams.map((t) => [t, 1600])),
    teamRatings: new Map(),
    squads: new Map(teams.map((t) => [t, squad()])),
    sent: new Map(),
    ...more,
  }
}
const left = (k: Known) => likelyRatings(k).map((r) => ('left' in r ? r.left : null))
const sent = (k: Known) => likelyRatings(k).map((r) => ('sent' in r ? r.sent : null))

describe('likelyRatings', () => {
  it("rates a team's only boat with its best two skippers and crews", () => {
    expect(left(known({ field: field([1, 2]) }))).toEqual([1610, 1610])
  })

  it('gives a second boat the next two', () => {
    expect(left(known({ field: field([1, 1, 1]) }))).toEqual([1610, 1500, 1390])
  })

  it('leaves out those a stronger regatta that weekend takes', () => {
    const fleetRatings = new Map([[1, 1600], [2, 1500], [3, 1900]])
    const stronger = field([1, 3])
    expect(left(known({ field: field([1, 2]), others: [stronger], fleetRatings }))).toEqual([1500, 1610])
    // From there, the weaker one takes nobody.
    expect(left(known({ field: stronger, others: [field([1, 2])], fleetRatings }))).toEqual([1610, 1610])
  })

  it('sends the best to a championship however strong the other one is, and never to a JV regatta', () => {
    const fleetRatings = new Map([[1, 1600], [2, 1500], [3, 1900]])
    const other = (more: Partial<Field>) => left(known({ field: field([1, 3]), others: [field([1, 2], more)], fleetRatings }))
    expect(other({ type: 'conference_championship' })).toEqual([1500, 1610])
    expect(other({ name: 'Fall Open JV' })).toEqual([1610, 1610])
    expect(left(known({ field: field([1, 2], { name: 'Fall Open JV' }), others: [field([1, 2])], fleetRatings }))).toEqual([1500, 1500])
  })

  it('has a stand-in for every sailor a team is short of, and for a team nobody knows', () => {
    const squads = new Map([[1, squad({ skipper: [100], crew: [] })]])
    expect(left(known({ field: field([1, 2]), squads }))).toEqual([1500 + (100 - 37) / 2, 1500 - 250 - 37])
  })

  it('goes most by those sent lately, and to regattas about as strong', () => {
    const went = (own: number, more: Partial<Sent> = {}): Sent => ({ role: 'skipper', daysAgo: 7, strength: 1600, own, ...more })
    const of = (...all: Sent[]) => sent(known({ field: field([1]), sent: new Map([[1, all]]) }))[0]!
    expect(of()).toBe(1500 - 37)
    expect(of(went(100))).toBeGreaterThan(1500)
    expect(of(went(100), went(100))).toBeGreaterThan(of(went(100)))
    expect(of(went(100), went(-100, { daysAgo: 200 }))).toBeGreaterThan(of(went(-100), went(100, { daysAgo: 200 })))
    expect(of(went(100), went(-100, { strength: 2000 }))).toBeGreaterThan(of(went(-100), went(100, { strength: 2000 })))
  })

  it('goes by the team racing ranking in team racing, and by fleet racing for teams not on it', () => {
    const ratings = likelyRatings(known({ field: field([1, 2]), teamRacing: true, teamRatings: new Map([[1, 1700]]) }))
    expect(ratings[0]).toEqual({ teamRacing: 1700 })
    expect('teamRacing' in ratings[1]! && ratings[1].teamRacing).toBeCloseTo(1.53 * 1610 - 1198)
  })
})

describe('canExpect', () => {
  const six = field([1, 2, 3, 4, 5, 6])
  it('needs six boats, two thirds of them rated', () => {
    expect(canExpect(known({ field: six }))).toBe(true)
    expect(canExpect(known({ field: field([1, 2, 3, 4, 5]) }))).toBe(false)
    const rated = (n: number) => canExpect(known({ field: six, fleetRatings: new Map([1, 2, 3, 4, 5, 6].slice(0, n).map((t) => [t, 1600])) }))
    expect([rated(4), rated(3)]).toEqual([true, false])
  })
  it('takes either rating in team racing', () => {
    const teams = new Map([1, 2, 3, 4].map((t) => [t, 1600]))
    expect(canExpect(known({ field: six, teamRacing: true, fleetRatings: teams }))).toBe(true)
    expect(canExpect(known({ field: six, teamRacing: true, fleetRatings: new Map(), teamRatings: teams }))).toBe(true)
    expect(canExpect(known({ field: six, fleetRatings: new Map(), teamRatings: teams }))).toBe(false)
  })
})

describe('isForecast', () => {
  const regatta = { name: 'Fall Open', scoring: 'standard' as const, divisionCount: 2, singlehanded: false }
  it('leaves out what the ratings say too little about', () => {
    expect(isForecast(regatta)).toBe(true)
    expect(isForecast({ ...regatta, name: 'Match Race Nationals' })).toBe(false)
    for (const name of ['First Year Icebreaker', 'NW Frosh-Soph', 'Freshman Champs']) expect(isForecast({ ...regatta, name })).toBe(false)
    expect(isForecast({ ...regatta, divisionCount: 1 })).toBe(false)
    expect(isForecast({ ...regatta, divisionCount: 1, singlehanded: true })).toBe(false)
  })
})

describe('expectedPlaces', () => {
  it('puts the best first, whatever order they come in', () => {
    expect(expectedPlaces([0, 2, 1]).map((b) => b.place)).toEqual([3, 1, 2])
  })

  it('gives even boats an even chance, and the whole field to finish in', () => {
    const boats = expectedPlaces(new Array(10).fill(0))
    for (const b of boats) expect(b.topThree).toBeCloseTo(0.3, 10)
    expect(boats[4]!.best).toBeLessThan(4)
    expect(boats[4]!.worst).toBeGreaterThan(7)
  })

  it('gets the chances right, when they can be worked out by hand', () => {
    // One boat with 3 times the odds of each of the other three. It's last if they all go ahead of it: 3 in 6, 2 in 5 and 1 in 4.
    const [best] = expectedPlaces([Math.log(3), 0, 0, 0])
    expect(best!.topThree).toBeCloseTo(1 - (3 / 6) * (2 / 5) * (1 / 4), 10)
  })

  it('is sure of a boat far ahead, and always has the place in the range', () => {
    const boats = expectedPlaces([20, 1, 0.5, 0, 0, -0.5, -1, -20])
    expect(boats[0]).toMatchObject({ place: 1, best: 1, worst: 1 })
    expect(boats[0]!.topThree).toBeCloseTo(1, 6)
    expect(boats[7]).toMatchObject({ place: 8, best: 8, worst: 8 })
    expect(boats[7]!.topThree).toBeCloseTo(0, 6)
    for (const b of boats) expect(b.best <= b.place && b.place <= b.worst).toBe(true)
  })

  it('never gives a boat behind another the better chance of a top three', () => {
    const boats = expectedPlaces([1.02, 1.01, 1, 0.99, 0.5, 0.49, 0.1])
    for (let i = 1; i < boats.length; i++) expect(boats[i]!.topThree).toBeLessThan(boats[i - 1]!.topThree)
  })

  it('says the same every time', () => {
    expect(expectedPlaces([1, 0.5, 0])).toEqual(expectedPlaces([1, 0.5, 0]))
  })
})

describe('chancesOf', () => {
  it('counts a rating for more at a championship', () => {
    const gap = (type: RegattaType) => {
      const [a, b] = chancesOf([{ left: 1700, sent: 1700 }, { left: 1600, sent: 1600 }], type)
      return a! - b!
    }
    expect(gap('championship')).toBeGreaterThan(gap('fundamental'))
  })
})
