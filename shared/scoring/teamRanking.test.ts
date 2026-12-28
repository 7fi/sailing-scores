import { describe, expect, it } from 'vitest'
import { countedRounds, placesFit, placesToSailFor, rankTeams, type RankedRace, type RankedRound, type TeamRankingInput } from './teamRanking'

/** Teams are A, B, C… and their ids 1, 2, 3… */
const id = (letter: string) => letter.charCodeAt(0) - 64
const letters = (ids: number[]) => ids.map((n) => String.fromCharCode(64 + n)).join('')

/**
 * Races as "A>B" (A won), "A=B" (tied) or "A-B" (not sailed). Points can follow: "A>B 9:12".
 * Without them the winner has 9 and the loser 12.
 */
function races(round: number, text: string): RankedRace[] {
  return text.split(',').map((t) => t.trim()).filter(Boolean).map((t) => {
    const m = /^([A-Z])([>=-])([A-Z])(?: (\d+):(\d+))?$/.exec(t)!
    return {
      round,
      entryIds: [id(m[1]!), id(m[3]!)],
      result: m[2] === '>' ? 'team1' : m[2] === '=' ? 'tie' : null,
      points: m[2] === '-' ? [0, 0] : [Number(m[4] ?? 9), Number(m[5] ?? 12)],
    }
  })
}
const round = (more: Partial<RankedRound> = {}): RankedRound => ({ sailOff: false, ended: false, placesFrom: null, ...more })

type Round = string | (Partial<RankedRound> & { races: string })
function rank(teams: string, rounds: Round[], more: Partial<TeamRankingInput> = {}) {
  const out = rankTeams({
    entryIds: [...teams].map(id),
    rounds: rounds.map((r) => round(typeof r === 'string' ? {} : { sailOff: r.sailOff, ended: r.ended, placesFrom: r.placesFrom ?? null })),
    races: rounds.flatMap((r, i) => races(i, typeof r === 'string' ? r : r.races)),
    changes: [],
    qualifiers: null,
    handOrders: [],
    setPlaces: [],
    ...more,
  })
  const of = (letter: string) => out.teams.find((t) => t.entryId === id(letter))!
  return {
    ...out,
    /** "1A 2B 2C 4D" */
    places: out.teams.map((t) => `${t.rank}${letters([t.entryId])}`).join(' '),
    note: (letter: string) => of(letter).tiebreakNote,
    record: (letter: string) => of(letter).record,
    calls: out.ties.map((t) => `${t.need} ${letters(t.entryIds.toSorted((a, b) => a - b))} for ${t.place}`),
  }
}
/** Seven or more teams, where E and up beat nobody the tied teams don't. Used to move a tie below the trophy places. */
const beatenBy = (winners: string, losers: string) => [...winners].flatMap((w) => [...losers].map((l) => `${w}>${l}`)).join(', ')

describe('records', () => {
  it('ranks by races won, with no tie to break', () => {
    const r = rank('ABCD', ['A>B, A>C, A>D, B>C, B>D, C>D'])
    expect(r.places).toBe('1A 2B 3C 4D')
    expect(r.record('B')).toEqual({ wins: 2, losses: 1, ties: 0 })
    expect(r.note('A')).toBeNull()
    expect(r.ties).toEqual([])
  })

  it('is empty until a race is sailed', () => {
    const r = rank('ABC', ['A-B, A-C, B-C'])
    expect(r.teams).toEqual([])
    expect(r.minimum.met).toBe(false)
    expect(rank('ABC', []).teams).toEqual([])
  })

  it('goes by the share won when teams have not sailed the same number (RRS D4.3(a))', () => {
    // A 3–1 is ahead of B 4–2 on share, though B has won more.
    const r = rank('ABCD', ['A>B, A>C, A>D, C>A, B>C, B>D', 'B>C, B>D, D>B'])
    expect(r.record('A')).toEqual({ wins: 3, losses: 1, ties: 0 })
    expect(r.record('B')).toEqual({ wins: 4, losses: 2, ties: 0 })
    expect(r.places.startsWith('1A 2B')).toBe(true)
  })

  it('counts a tied race as sailed but not won', () => {
    const r = rank('ABC', ['A=B, A>C, B>C'])
    expect(r.record('A')).toEqual({ wins: 1, losses: 0, ties: 1 })
    expect(r.record('C')).toEqual({ wins: 0, losses: 2, ties: 0 })
  })

  it('carries results forward through every round (PR 25(a))', () => {
    expect(rank('ABC', ['A>B, A>C, B>C', 'B>A, B>C, C>A']).record('B')).toEqual({ wins: 3, losses: 1, ties: 0 })
  })

  it('takes penalties off the record (PR 33(b))', () => {
    const r = rank('ABCD', ['A>B, A>C, A>D, B>C, B>D, C>D'], { changes: [{ entryId: 1, wins: -2, losses: 2 }, { entryId: 4, wins: -0.5, losses: 0 }] })
    expect(r.record('A')).toEqual({ wins: 1, losses: 2, ties: 0 })
    expect(r.record('D')).toEqual({ wins: -0.5, losses: 3, ties: 0 })
    expect(r.places).toBe('1B 2A 3C 4D')
    expect(r.note('A')).toBe('Tied at 1–2: broken by races between them (won 1)')
  })
})

describe('rounds cut short (PR 25(b)–(c))', () => {
  const full = 'A>B, A>C, A>D, B>C, B>D, C>D'

  it('counts a round while it is still being sailed', () => {
    expect(rank('ABCD', [full, 'D>A, B-C, A-B, C-D, A-C, B-D']).record('D')).toEqual({ wins: 1, losses: 3, ties: 0 })
  })

  it('leaves out a later round that ended early, whatever share was sailed', () => {
    const r = rank('ABCD', [full, { ended: true, races: 'D>A, D>B, D>C, B>A, C>A, B-C' }])
    expect(r.counted).toEqual([true, false])
    expect(r.record('D')).toEqual({ wins: 0, losses: 3, ties: 0 })
    expect(rank('ABCD', [full, { ended: true, races: 'D>A, D>B, D>C, B>A, C>A, B>C' }]).counted).toEqual([true, true])
  })

  it('keeps the first round from 80%, and below that only if nothing else counts', () => {
    const rounds = (ended: boolean) => [round({ ended }), round()]
    const ten = (sailed: number) => races(0, ['A>B', 'A>C', 'A>D', 'A>E', 'B>C', 'B>D', 'B>E', 'C>D', 'C>E', 'D>E'].map((t, i) => (i < sailed ? t : t.replace('>', '-'))).join(','))
    const next = races(1, 'A>B, A>C, B>C')
    expect(countedRounds(rounds(true), [...ten(8), ...next])).toEqual([true, true])
    expect(countedRounds(rounds(true), [...ten(7), ...next])).toEqual([false, true])
    expect(countedRounds([round({ ended: true })], ten(7))).toEqual([true])
  })

  it('treats every pool a regatta starts in as a first round', () => {
    const pools = [round({ ended: true }), round({ ended: true }), round({ ended: true })]
    const all = [...races(0, 'A>B, A>C, B>C'), ...races(1, 'D>E, D>F, E>F'), ...races(2, 'A>D, A-E')]
    expect(countedRounds(pools, all)).toEqual([true, true, false])
  })
})

describe('the least that makes a regatta (PR 25(a))', () => {
  it('needs 80% of a round robin', () => {
    const five = (n: number) => ['A>B', 'A>C', 'A>D', 'A>E', 'B>C', 'B>D', 'B>E', 'C>D', 'C>E', 'D>E'].slice(0, n).join(',')
    expect(rank('ABCDE', [five(7)]).minimum).toMatchObject({ met: false, pairs: 7, pairsNeeded: 8 })
    expect(rank('ABCDE', [five(8)]).minimum.met).toBe(true)
  })

  it('needs six races even when a round robin has fewer', () => {
    const once = 'A>B, A>C, B>C'
    expect(rank('ABC', [once]).minimum).toMatchObject({ met: false, races: 3, racesNeeded: 6 })
    expect(rank('ABC', [once, once]).minimum.met).toBe(true)
  })

  it("doesn't count a pair twice, or a sail-off", () => {
    expect(rank('ABCDE', ['A>B, A>C, A>D, A>E, B>C', 'A>B, A>C, A>D, A>E, B>C']).minimum).toMatchObject({ met: false, races: 10, pairs: 5 })
    expect(rank('ABC', ['A>B, A>C, B>C, A>B, A>C', { sailOff: true, races: 'B>C' }]).minimum.races).toBe(5)
  })
})

describe('ties for a trophy, between teams that all met', () => {
  it('goes to the winner of the race between them', () => {
    // A and B are 2–1 and B won; C and D are 1–2 and C won.
    const r = rank('ABCD', ['B>A, A>C, A>D, B>C, D>B, C>D'])
    expect(r.places).toBe('1B 2A 3C 4D')
    expect(r.note('B')).toBe('Tied at 2–1: broken by races between them (won 1)')
    expect(r.note('A')).toBe('Tied at 2–1: broken by races between them (won 0)')
    expect(r.ties).toEqual([])
  })

  const triangle = 'B>A 9:12, C>B 8:13, A>C 7:14, A>D, B>D, C>D'

  it('calls for a sail-off, and goes by points between them until there is one', () => {
    const r = rank('ABCD', [triangle])
    // Points between them: A 12+7=19, B 9+13=22, C 8+14=22. A is clear; B and C start again, and C beat B.
    expect(r.places).toBe('1A 2C 3B 4D')
    expect(r.note('A')).toBe('Tied at 2–1: broken by points in races between them (19)')
    expect(r.note('C')).toBe('Tied at 2–1: broken by points in races between them (22), then races between them (won 1)')
    expect(r.ties).toEqual([{ entryIds: [1, 2, 3], place: 1, need: 'sail_off', racing: false }])
  })

  it('takes the sail-off once it is sailed, and leaves it out of the records', () => {
    const r = rank('ABCD', [triangle, { sailOff: true, races: 'B>A, B>C, C>A' }])
    expect(r.places).toBe('1B 2C 3A 4D')
    expect(r.record('B')).toEqual({ wins: 2, losses: 1, ties: 0 })
    expect(r.note('B')).toBe('Tied at 2–1: broken by a sail-off (won 2)')
    expect(r.ties).toEqual([])
  })

  it('waits for every race of the sail-off', () => {
    expect(rank('ABCD', [triangle, { sailOff: true, races: 'B>A, B>C, C-A' }]).calls).toEqual(['sail_off ABC for 1'])
  })

  it('goes on to points when a sail-off settles nothing', () => {
    const r = rank('ABCD', [triangle, { sailOff: true, races: 'A>B, B>C, C>A' }])
    expect(r.places).toBe('1A 2C 3B 4D')
    expect(r.ties).toEqual([])
  })

  it('starts what a sail-off leaves tied again, without another sail-off (PR 25(e)(ii))', () => {
    // Everyone wins one of two against everyone, so all four are 3–3. In the sail-off A wins all, and B, C and D one each.
    const twice = (bc: string) => ['A>B, A>C, A>D, ' + bc + ', B>D, C>D', 'B>A, C>A, D>A, C>B, D>B, D>C']
    const sailOff = { sailOff: true, races: 'A>B, A>C, A>D, B>C, C>D, D>B' }
    const level = rank('ABCD', [...twice('B>C'), sailOff])
    expect(level.places).toBe('1A 2B 2C 2D')
    expect(level.note('B')).toBe('Tied at 3–3: partly broken by a sail-off (won 1), then the tie stands')
    expect(level.calls).toEqual(['stands BCD for 2'])
    // With a point less for B in a race between them, and one more for C, points separate all three.
    const points = rank('ABCD', [...twice('B>C 8:13'), sailOff])
    expect(points.places).toBe('1A 2B 3D 4C')
    expect(points.ties).toEqual([])
  })

  it('lets the tie stand when points are level too', () => {
    const r = rank('ABCD', ['B>A, C>B, A>C, A>D, B>D, C>D', { sailOff: true, races: 'A>B, B>C, C>A' }])
    expect(r.places).toBe('1A 1B 1C 4D')
    expect(r.note('A')).toBe('Tied at 2–1: only a later sail-off can break it')
    // The sail-off was made for the place, so it matters to someone: the chair schedules another.
    expect(r.calls).toEqual(['future_sail_off ABC for 1'])
  })

  it('counts every time they met', () => {
    const r = rank('AB', ['A>B, B>A, A>B'])
    expect(r.places).toBe('1A 2B')
    const split = rank('AB', ['A>B 8:13, B>A 10:11'])
    expect(split.calls).toEqual(['sail_off AB for 1'])
    // A 8+11=19, B 13+10=23.
    expect(split.places).toBe('1A 2B')
  })

  it('counts an earlier sail-off among the races between them, but not as the sail-off for this tie', () => {
    const r = rank('AB', ['A>B', { sailOff: true, races: 'B>A' }, 'B>A'])
    expect(r.places).toBe('1B 2A')
    expect(r.note('B')).toBe('Tied at 1–1: broken by races between them (won 2)')
    // C wasn't in it, so it's left out of a tie that C is in: B would have two more races to win.
    const three = rank('ABC', ['A>B, B>C, C>A', { sailOff: true, races: 'B>A' }, 'A>B, B>C, C>A'])
    expect(three.calls).toEqual(['sail_off ABC for 1'])
    expect(three.places).toBe('1A 1B 1C')
  })

  it('takes a sail-off that was held although the races between them had decided it', () => {
    const r = rank('AB', ['A>B, B>A, A>B, B>A', { sailOff: true, races: 'B>A' }])
    expect(r.places).toBe('1B 2A')
    const needless = rank('ABCD', ['A>B, A>C, D>A, B>C, B>D, C>D', { sailOff: true, races: 'B>A' }])
    expect(needless.places).toBe('1B 2A 3C 4D')
    expect(needless.note('B')).toBe('Tied at 2–1: broken by a sail-off (won 1)')
  })

  it('goes by points in the first races and the sail-off together (nationals, spring 2025)', () => {
    // Tulane, Navy and Boston College, as T, N and B, for the last two places in the round of 8.
    const races = ['T>N 6:15, N>B 7:14, B>T 9:12', { sailOff: true, races: 'B>T 9:12, T>N 9:12, N>B 10:11' }]
    const r = rank('TNB', races, { qualifiers: 2 })
    expect(r.places).toBe('1T 2B 3N')
    expect(r.note('B')).toBe('Tied at 1–1: broken by points in races between them (43)')
  })
})

describe('ties for a trophy, between teams that did not all meet', () => {
  // A and B are 2–1 and never met. All the others are common opponents: A has 9+9+11 points against them and B 7+12+9.
  const apart = 'A>C 9:12, A>D 9:12, B>C 7:14, D>B 9:12, B>E, E>A 10:11, C>D, C>E, D>E'

  it('calls for a sail-off first, then goes by points against common opponents', () => {
    const r = rank('ABCDE', [apart])
    expect(r.calls).toEqual(['sail_off AB for 1'])
    expect(r.places).toBe('1B 2A 3C 4D 5E')
    expect(r.note('B')).toBe('Tied at 2–1: broken by points a race against common opponents (9.33)')
  })

  it('takes the sail-off when there is one', () => {
    expect(rank('ABCDE', [apart, { sailOff: true, races: 'A>B' }]).places).toBe('1A 2B 3C 4D 5E')
  })

  it('stands without common opponents, and after a sail-off that settles nothing it takes a future one', () => {
    const r = rank('ABCD', ['A>C, B>D'])
    expect(r.places).toBe('1A 1B 3C 3D')
    expect(r.calls).toEqual(['sail_off AB for 1', 'sail_off CD for 3'])
    expect(rank('ABCD', ['A>C, B>D', { sailOff: true, races: 'A=B' }]).calls).toContain('future_sail_off AB for 1')
  })
})

describe('ties for lower places', () => {
  // A, B and C beat everyone below; D, E and F go round in a triangle; G loses to all.
  const top = `A>B, A>C, B>C, ${beatenBy('ABC', 'DEFG')}`
  const low = (triangle: string) => `${top}, ${triangle}, ${beatenBy('DEF', 'G')}`

  it('go by races, then points between them, without a sail-off', () => {
    const r = rank('ABCDEFG', [low('D>E 9:12, E>F 8:13, F>D 7:14')])
    // D 9+14=23, E 12+8=20, F 13+7=20. E and F start again: E beat F.
    expect(r.places).toBe('1A 2B 3C 4E 5F 6D 7G')
    expect(r.ties).toEqual([])
  })

  it('stand when those are level', () => {
    const r = rank('ABCDEFG', [low('D>E, E>F, F>D')])
    expect(r.places).toBe('1A 2B 3C 4D 4E 4F 7G')
    expect(r.note('D')).toBe('Tied at 2–4: the tie stands')
    expect(r.calls).toEqual(['stands DEF for 4'])
  })

  it('call for a sail-off when the place qualifies for something', () => {
    const level = low('D>E, E>F, F>D')
    expect(rank('ABCDEFG', [level], { qualifiers: 4 }).calls).toEqual(['sail_off DEF for 4'])
    expect(rank('ABCDEFG', [level], { qualifiers: 5 }).calls).toEqual(['sail_off DEF for 4'])
    // Everyone in the tie goes on, or nobody does.
    expect(rank('ABCDEFG', [level], { qualifiers: 6 }).calls).toEqual(['stands DEF for 4'])
    expect(rank('ABCDEFG', [level], { qualifiers: 3 }).calls).toEqual(['stands DEF for 4'])
    const after = rank('ABCDEFG', [level, { sailOff: true, races: 'D>E, E>F, F>D' }], { qualifiers: 4 })
    expect(after.calls).toEqual(['future_sail_off DEF for 4'])
  })

  it('take a sail-off that was held anyway', () => {
    expect(rank('ABCDEFG', [low('D>E, E>F, F>D'), { sailOff: true, races: 'F>D, F>E, E>D' }]).places).toBe('1A 2B 3C 4F 5E 6D 7G')
  })

  it('start again by the rule for the place that is left: a tie for a trophy can end below it', () => {
    // C, D and E are 4–6 and tied for 3rd. C won all four races against the others, so D and E are left, for 4th.
    const r = rank('ABCDEF', [
      `${beatenBy('A', 'BCDEF')}, ${beatenBy('B', 'CDEF')}, C>D, C>E, D>E, D>F, E>F, F>C`,
      'A>B, A>C, A>D, E>A, A>F, B>C, D>B, B>E, B>F, C>D, C>E, E>D, D>F, E>F, F>C',
    ])
    expect(['C', 'D', 'E'].map((t) => r.record(t))).toEqual(Array(3).fill({ wins: 4, losses: 6, ties: 0 }))
    expect(r.places).toBe('1A 2B 3C 4D 4E 6F')
    expect(r.calls).toEqual(['stands DE for 4'])
  })

  it('and still call for a sail-off when the place left is a trophy', () => {
    // A, B and C are 4–4 and tied for 2nd. A won all four between them; B and C won one each and are left, for 3rd.
    const r = rank('ABCDE', [
      'A>B, A>B, A>C, A>C, B>C, C>B',
      'D>A, D>A, D>A, D>A, B>D, B>D, B>D, D>B, C>D, C>D, C>D, D>C',
      'E>D, E>D, E>D',
    ])
    expect(r.places).toBe('1E 2A 3B 3C 5D')
    expect(r.calls).toEqual(['sail_off BC for 3'])
  })
})

describe('races of an unfinished round', () => {
  const first = 'B>A 9:12, C>B 8:13, A>C 7:14, A>D, B>D, C>D'

  it('serve as the sail-off between teams that all met in it (PR 25(d)(ii))', () => {
    const r = rank('ABCD', [first, { ended: true, races: 'C>A, C>B, B>A, D>A, A-B' }])
    expect(r.places).toBe('1C 2B 3A 4D')
    expect(r.record('D')).toEqual({ wins: 0, losses: 3, ties: 0 })
    expect(r.note('C')).toBe('Tied at 2–1: broken by races of an unfinished round, as a sail-off (won 2)')
    expect(r.ties).toEqual([])
  })

  it("don't when some of them hadn't met, or for a place without a sail-off", () => {
    expect(rank('ABCD', [first, { ended: true, races: 'C>A, C>B, A-B' }]).calls).toEqual(['sail_off ABC for 1'])
  })

  it('give way to a sail-off made for the purpose', () => {
    const r = rank('AB', ['A>B, B>A', { ended: true, races: 'A>B, A-B' }, { sailOff: true, races: 'B>A' }])
    expect(r.places).toBe('1B 2A')
  })
})

describe('an order set by hand', () => {
  const level = 'B>A, C>B, A>C, A>D, B>D, C>D'

  it('breaks a tie of exactly those teams', () => {
    const r = rank('ABCD', [level], { handOrders: [{ entryIds: [3, 1, 2], note: 'Coin toss' }] })
    expect(r.places).toBe('1C 2A 3B 4D')
    expect(r.note('C')).toBe('Tied at 2–1: broken by an order set by hand (Coin toss)')
    expect(r.calls).toEqual(['by_hand ABC for 1'])
    expect(rank('ABCD', [level], { handOrders: [{ entryIds: [3, 1], note: null }] }).calls).toEqual(['sail_off ABC for 1'])
  })

  it('gives way to what the rules can settle', () => {
    expect(rank('AB', ['A>B'], { handOrders: [{ entryIds: [2, 1], note: null }] }).places).toBe('1A 2B')
    expect(rank('ABCD', [level, { sailOff: true, races: 'A>B, A>C, B>C' }], { handOrders: [{ entryIds: [3, 1, 2], note: null }] }).places).toBe('1A 2B 3C 4D')
  })
})

describe('gold and silver', () => {
  const first = 'A>B, A>C, A>D, B>C, B>D, C>D'

  it('keeps each group in its places, whatever the records', () => {
    const r = rank('ABCD', [first, { placesFrom: 1, races: 'B>A, B>A' }, { placesFrom: 3, races: 'D>C, D>C, D>C, D>C' }])
    expect(r.places).toBe('1B 2A 3D 4C')
    expect(r.teams.map((t) => t.group)).toEqual([1, 1, 2, 2])
  })

  it('puts teams in no group last when the groups leave no room for them', () => {
    const r = rank('ABCDEF', [`${first}, ${beatenBy('ABCD', 'EF')}, F>E`, { placesFrom: 1, races: 'A>B' }, { placesFrom: 3, races: 'C>D' }])
    expect(r.places).toBe('1A 2B 3C 4D 5F 6E')
    expect(r.teams.map((t) => t.group)).toEqual([1, 1, 2, 2, 3, 3])
  })

  it('puts teams in no group between those that are', () => {
    const r = rank('ABCDEF', [`${first}, ${beatenBy('ABCD', 'EF')}, F>E`, { placesFrom: 1, races: 'B>A 8:13' }, { placesFrom: 5, races: 'E>F 8:13' }])
    expect(r.places).toBe('1B 2A 3C 4D 5E 6F')
    expect(r.teams.map((t) => t.group)).toEqual([1, 1, 2, 2, 3, 3])
  })

  it('puts a final four ahead of the rest of the top eight it came from', () => {
    const r = rank('ABCDEF', [`${first}, ${beatenBy('ABCD', 'EF')}, E>F`, { placesFrom: 1, races: 'C>A, C>B, B>A, D>A, D>B, C>D' }, { placesFrom: 1, races: 'D>C' }])
    expect(r.teams.map((t) => t.group)).toEqual([1, 1, 2, 2, 3, 3])
    expect(letters(r.teams.slice(0, 2).map((t) => t.entryId)).split('').sort().join('')).toBe('CD')
  })

  it('applies from when the group is made, before it races', () => {
    const r = rank('ABCD', ['B>A, C>B, A>C, A>D, B>D, C>D', { placesFrom: 1, races: 'B-C' }])
    expect(r.teams.slice(0, 2).map((t) => t.entryId).sort()).toEqual([2, 3])
    expect(r.ties.every((t) => t.racing)).toBe(true)
  })
})

it('says when tied teams still have races to sail', () => {
  expect(rank('ABC', ['A>C, B>C, A-B']).note('A')).toBeNull()
  expect(rank('ABC', ['A>C, B>C, A-B']).ties).toEqual([expect.objectContaining({ entryIds: [1, 2], racing: true })])
})

describe('places the scorer sets', () => {
  const RACES = ['A>B, A>C, A>D, B>C, B>D, C>D']
  const set = (text: string) => text.split(' ').map((t) => ({ entryId: id(t[1]!), place: Number(t[0]), note: null }))

  it('go before the rules, and the other teams keep their order around them', () => {
    const r = rank('ABCD', RACES, { setPlaces: [{ entryId: id('C'), place: 1, note: 'Won the final' }] })
    expect(r.places).toBe('1C 2A 3B 4D')
    expect(r.note('C')).toBe('Place set by hand: Won the final')
    expect(r.note('A')).toBeNull()
    expect(r.record('C')).toEqual({ wins: 1, losses: 2, ties: 0 })
    expect(rank('ABCD', RACES, { setPlaces: set('2D 4A') }).places).toBe('1B 2D 3C 4A')
  })

  it('can be shared', () => {
    expect(rank('ABCD', RACES, { setPlaces: set('1C 1D') }).places).toBe('1C 1D 3A 4B')
    expect(rank('ABCD', RACES, { setPlaces: set('2C 2D') }).places).toBe('1A 2C 2D 4B')
  })

  it('take a team out of a tie, and keep the rest of the tie together', () => {
    const tied = ['A>B 9:12, B>C 9:12, C>A 9:12, A>D, B>D, C>D']
    expect(rank('ABCD', tied).calls).toEqual(['sail_off ABC for 1'])
    const r = rank('ABCD', tied, { setPlaces: set('1D') })
    expect(r.places).toBe('1D 2A 2B 2C')
    expect(r.calls).toEqual(['sail_off ABC for 2'])
    const last = rank('ABCD', tied, { setPlaces: set('1A 2B') })
    expect(last.calls).toEqual([])
    expect(last.places).toBe('1A 2B 3C 4D')
    expect(last.note('C')).toBeNull()
  })

  it('keep the parts of the ranking where they were', () => {
    const split = [...RACES, { races: 'B>A 9:11', placesFrom: 1 }]
    const r = rank('ABCD', split, { setPlaces: set('1C') })
    expect(r.places).toBe('1C 2A 3B 4D')
    expect(r.teams.map((t) => t.group)).toEqual([1, 1, 2, 2])
  })

  it("are left out when they no longer fit, and for teams that aren't there", () => {
    expect(rank('ABCD', RACES, { setPlaces: set('5C') }).places).toBe('1A 2B 3C 4D')
    expect(rank('ABCD', RACES, { setPlaces: set('1Z 2D') }).places).toBe('1A 2D 3B 4C')
  })

  it('have to fit together', () => {
    const fit = (...places: number[]) => placesFit(places.map((place) => ({ place })), 4)
    expect(fit()).toBe(true)
    expect(fit(4, 1, 2, 3)).toBe(true)
    expect(fit(1, 1, 3)).toBe(true)
    expect(fit(3, 3)).toBe(true)
    expect(fit(3, 3, 4)).toBe(false)
    expect(fit(1, 1, 2)).toBe(false)
    expect(fit(4, 4)).toBe(false)
    expect(fit(5)).toBe(false)
  })
})

describe('the places a later round is for', () => {
  const sailed = races(0, 'A>B, C>D, E>F')
  const from = (teams: string, ranking = 'ABCDEF', list = sailed) => placesToSailFor([...teams].map(id), [...ranking].map(id), list)

  it('is the best place its teams have now', () => {
    expect(from('ABCD')).toBe(1)
    expect(from('FE')).toBe(5)
    // Third sits out, and the round is still for the places from 1st.
    expect(from('ABD')).toBe(1)
  })

  it("isn't for places with every team, or with one that hasn't raced", () => {
    expect(from('ABCDEF')).toBeNull()
    expect(from('')).toBeNull()
    expect(from('AB', 'ABCDEF', races(0, 'A>C, B-D'))).toBeNull()
  })

  it('leaves places above it to a team that sits the round out', () => {
    // A has won everything, and B to E sail for 2nd to 5th. F is 6th.
    const first = 'A>B, A>C, A>D, A>E, A>F, B>C, B>D, B>E, B>F, C>D, C>E, C>F, D>E, D>F, E>F'
    const r = rank('ABCDEF', [first, { races: 'B>C, B>D, B>E, C>D, C>E, D>E', placesFrom: 2 }])
    expect(r.record('B').wins).toBeGreaterThan(r.record('A').wins)
    expect(r.places).toBe('1A 2B 3C 4D 5E 6F')
  })
})
