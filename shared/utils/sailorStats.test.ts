import { describe, expect, it } from 'vitest'
import { likelyRange, regattaWind, sailorStats, shareBeaten, tallyRaces, type StatRace } from './sailorStats'

let regatta = 0
const race = (r: Partial<StatRace> = {}): StatRace => ({
  raceId: 1,
  regattaId: 1,
  regatta: { season: 'f25', slug: 'moody', name: 'Moody', startDate: '2025-10-04' },
  kind: 'fleet',
  season: 'f25',
  role: 'skipper',
  division: 'A',
  venue: { slug: 'charles', name: 'Charles River' },
  wind: 'light',
  partners: [{ slug: 'ada', name: 'Ada' }],
  opponent: null,
  fleet: 11,
  place: 1,
  code: null,
  points: r.place ?? (r.code ? (r.fleet ?? 11) + 1 : 1),
  ...r,
})
const code = (c: StatRace['code'], r: Partial<StatRace> = {}) => race({ place: null, code: c, points: 12, ...r })
const teamRace = (outcome: StatRace['outcome'], r: Partial<StatRace> = {}) =>
  race({ kind: 'team', division: null, fleet: 6, place: null, points: null, outcome, ...r })

describe('shareBeaten', () => {
  it('is of the other boats, whatever the size of the fleet', () => {
    expect(shareBeaten(race({ place: 1 }))).toBe(1)
    expect(shareBeaten(race({ place: 11 }))).toBe(0)
    expect(shareBeaten(race({ place: 6 }))).toBe(0.5)
    expect(shareBeaten(race({ place: 6, fleet: 21 }))).toBe(0.75)
  })

  it('is none for a penalty, and in a fleet of one', () => {
    expect(shareBeaten(code('OCS'))).toBe(0)
    expect(shareBeaten(race({ place: 1, fleet: 1 }))).toBe(0)
  })

  it('is the race won in team racing, with half for a tie', () => {
    expect([teamRace('win'), teamRace('loss'), teamRace('tie')].map(shareBeaten)).toEqual([1, 0, 0.5])
  })
})

describe('tallyRaces', () => {
  it('averages places and shares, with a penalty as the place it scored', () => {
    const t = tallyRaces([race({ place: 1 }), race({ place: 4 }), code('DSQ')])!
    expect(t).toMatchObject({ races: 3, regattas: 1, firsts: 1, topThree: 1, startPenalties: 0, fleet: 11, record: null })
    expect(t.place).toBeCloseTo((1 + 4 + 12) / 3)
    expect(t.share).toBeCloseTo((1 + 0.7 + 0) / 3)
  })

  it('leaves out races not started or given redress', () => {
    expect(tallyRaces([race({ place: 3 }), code('DNS'), code('RDG', { points: 2.5 }), code('BKD'), code('BYE')])).toMatchObject({ races: 1, place: 3 })
    expect(tallyRaces([code('DNS')])).toBeNull()
    expect(tallyRaces([])).toBeNull()
  })

  it('counts penalties at the start apart from others', () => {
    expect(tallyRaces([code('OCS'), code('UFD'), code('BFD'), code('DSQ'), race()])).toMatchObject({ races: 5, startPenalties: 3 })
  })

  it('has a record and no places in team racing', () => {
    const t = tallyRaces([teamRace('win'), teamRace('win'), teamRace('loss'), teamRace('tie')])!
    expect(t).toMatchObject({ record: { wins: 2, losses: 1, ties: 1 }, share: 0.625, place: null, fleet: null })
  })
})

describe('likelyRange', () => {
  it('is wide with few races and narrow with many', () => {
    const few = likelyRange(0.6, [3], 'fleet')
    const many = likelyRange(0.6, Array.from({ length: 60 }, () => 12), 'fleet')
    expect(few.high - few.low).toBeGreaterThan(0.5)
    expect(many.high - many.low).toBeLessThan(0.08)
  })

  it('trusts races at several regattas more than as many at one', () => {
    const width = (races: number[]) => {
      const r = likelyRange(0.5, races, 'fleet')
      return r.high - r.low
    }
    expect(width([12])).toBeGreaterThan(width([4, 4, 4]))
  })

  it('stays within none and all, and is never sure of two wins', () => {
    expect(likelyRange(1, [2], 'team').high).toBe(1)
    expect(likelyRange(1, [2], 'team').low).toBeLessThan(0.7)
    expect(likelyRange(0.02, [2], 'fleet').low).toBe(0)
  })
})

describe('regattaWind', () => {
  it("goes by the average of its days, unless they had nothing in common", () => {
    expect(regattaWind({ lightest: 4, heaviest: 5, average: 4.5 })).toBe('light')
    expect(regattaWind({ lightest: 5, heaviest: 9, average: 7 })).toBe('medium')
    expect(regattaWind({ lightest: 11, heaviest: 14, average: 12.5 })).toBe('heavy')
    expect(regattaWind({ lightest: 5.9, heaviest: 12, average: 8 })).toBe('mixed')
  })
})

describe('sailorStats', () => {
  const races = [
    ...Array.from({ length: 4 }, () => race({ regattaId: ++regatta, place: 2, season: 's26' })),
    race({ regattaId: ++regatta, place: 6, division: 'B', partners: [{ slug: 'ben', name: 'Ben' }], wind: null }),
    race({ regattaId: ++regatta, place: 11, division: null, role: 'crew', fleet: 18 }),
    code('DNS', { regattaId: 1 }),
    teamRace('win', { regattaId: ++regatta }),
    race({ regattaId: ++regatta, kind: 'singlehanded', partners: [], division: null }),
  ]

  it('starts with the kind of racing they do most, and keeps the kinds apart', () => {
    const s = sailorStats(races)
    expect(s.kinds.map((k) => [k.kind, k.total.races])).toEqual([['fleet', 6], ['singlehanded', 1], ['team', 1]])
    expect(s.kinds[2]!.total.record).toEqual({ wins: 1, losses: 0, ties: 0 })
    expect(s.kind).toBe('fleet')
    expect(s.total!.races).toBe(6)
    expect(sailorStats(races, { racing: 'team' }).total).toMatchObject({ races: 1, record: { wins: 1 } })
  })

  it('groups races in reading order', () => {
    const { by, leftOut, windKnown } = sailorStats(races)
    expect(by.season!.map((g) => [g.key, g.races])).toEqual([['f25', 2], ['s26', 4]])
    expect(by.division!.map((g) => g.key)).toEqual(['A', 'B', 'one'])
    expect(by.fleet!.map((g) => g.key)).toEqual(['medium', 'large'])
    expect(by.partner!.map((g) => [g.name, g.races])).toEqual([['Ada', 5], ['Ben', 1]])
    expect(leftOut).toEqual([{ code: 'DNS', races: 1 }])
    expect(windKnown).toBe(5)
  })

  it('adds up every kind of racing, whatever is picked, without races not started', () => {
    const { career } = sailorStats(races, { racing: 'team', season: 'f25' })
    expect(career).toMatchObject({ races: 8, seasons: 2 })
    expect(career).toEqual(sailorStats(races).career)
    expect(sailorStats([race({ regattaId: 1 }), teamRace('win', { regattaId: 2 }), race({ regattaId: 1 })]).career).toMatchObject({ races: 3, regattas: 2 })
  })

  it('has opponents in team racing only, each with its own name', () => {
    // A college and a venue can have the same slug.
    const yale = { slug: 'yale', name: 'Yale University' }
    const venue = { slug: 'yale', name: 'Yale Corinthian' }
    const some = [teamRace('win', { opponent: yale, venue }), teamRace('loss', { opponent: yale, venue }), teamRace('win', { opponent: { slug: 'mit', name: 'MIT' }, venue })]
    const { by } = sailorStats(some)
    expect(by.opponent!.map((g) => [g.key, g.name, g.races, g.share])).toEqual([['yale', 'Yale University', 2, 0.5], ['mit', 'MIT', 1, 1]])
    expect(by.venue!.map((g) => g.name)).toEqual(['Yale Corinthian'])
    expect(sailorStats(some, { opponent: 'mit' }).total!.races).toBe(1)
    expect(sailorStats([race()]).by.opponent).toBeUndefined()
  })

  it('filters everything but the breakdown the filter is in', () => {
    const s = sailorStats(races, { division: 'B' })
    expect(s.total!.races).toBe(1)
    expect(s.by.division!.map((g) => [g.key, g.races])).toEqual([['A', 4], ['B', 1], ['one', 1]])
    expect(s.by.partner!.map((g) => g.key)).toEqual(['ben'])
  })

  it("ignores filters that mean nothing for the kind of racing, and kinds they've never done", () => {
    const s = sailorStats(races, { racing: 'team', division: 'B', season: 'f25' })
    expect(s.filters).toEqual({ season: 'f25' })
    expect(s.total!.races).toBe(1)
    expect(s.by.division).toBeUndefined()
    expect(sailorStats([race()], { racing: 'team' }).kind).toBe('fleet')
  })

  it('has an answer when nothing matches, and for someone who has never raced', () => {
    expect(sailorStats(races, { venue: 'nowhere' }).total).toBeNull()
    expect(sailorStats([])).toMatchObject({ kinds: [], total: null, penalties: [], leftOut: [] })
  })
})
