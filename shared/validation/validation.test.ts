import { describe, expect, it } from 'vitest'
import { nextEntryName, nextSlug } from '../utils/slug'
import { validateRaceFinishes, type FinishInput, type RaceContext } from './finishes'
import { inTwoBoats, lineupWarnings, parseRaceList, validateRp, type LineupContext, type RpContext, type RpLineInput } from './rp'

const finish = (entryId: number, place: number | null, extra: Partial<FinishInput> = {}): FinishInput => ({
  entryId,
  division: 'A',
  place,
  code: null,
  assignedPoints: null,
  ...extra,
})

describe('validateRaceFinishes', () => {
  const standard: RaceContext = { format: 'standard', entryIds: [1, 2, 3], divisionCount: 2, divisions: ['A'] }

  it('accepts a complete or partial race', () => {
    expect(validateRaceFinishes([finish(1, 1), finish(2, 2), finish(3, 3)], standard)).toEqual([])
    expect(validateRaceFinishes([finish(1, 2), finish(2, null, { code: 'DNF' })], standard)).toEqual([])
  })

  it('needs at least one finish, ignoring blank rows', () => {
    expect(validateRaceFinishes([finish(1, null)], standard)).toEqual(['Enter at least one finish, or delete the race.'])
  })

  it('rejects places outside the fleet and repeated places', () => {
    expect(validateRaceFinishes([finish(1, 4)], standard)).toEqual(['Place 4 is outside 1–3.'])
    expect(validateRaceFinishes([finish(1, 1), finish(2, 1)], standard)).toEqual(['Place 1 is used 2 times in division A.'])
  })

  it('rejects unknown entries, wrong divisions and repeated boats', () => {
    expect(validateRaceFinishes([finish(9, 1)], standard)).toEqual(['Entry 9 is not in this regatta.'])
    expect(validateRaceFinishes([finish(1, 1, { division: 'B' })], standard)).toEqual(['Division B is not part of this race.'])
    expect(validateRaceFinishes([finish(1, 1), finish(1, 2)], standard)).toContain('A boat is listed twice in division A.')
  })

  it('in combined scoring, places run across every division', () => {
    const combined: RaceContext = { format: 'combined', entryIds: [1, 2, 3], divisionCount: 2, divisions: ['A', 'B'] }
    expect(validateRaceFinishes([finish(1, 6), finish(1, 5, { division: 'B' })], combined)).toEqual([])
    expect(validateRaceFinishes([finish(1, 7)], combined)).toEqual(['Place 7 is outside 1–6.'])
    expect(validateRaceFinishes([finish(1, 2), finish(2, 2, { division: 'B' })], combined)).toEqual(['Place 2 is used 2 times.'])
  })

  it('allows assigned points only with a code', () => {
    expect(validateRaceFinishes([finish(1, 2, { code: 'RDG', assignedPoints: 1.5 })], standard)).toEqual([])
    expect(validateRaceFinishes([finish(1, null, { code: 'DSQ', assignedPoints: 3 })], standard)).toEqual([])
    expect(validateRaceFinishes([finish(1, 2, { assignedPoints: 3 })], standard)).toEqual(['Assigned points need a code.'])
  })
})

describe('validateRp', () => {
  const ctx: RpContext = {
    raceNumbers: [1, 2, 3, 4],
    crewCount: 1,
    roster: new Map([
      [10, 'Ann Lee'],
      [11, 'Bo Diaz'],
      [12, 'Cy Park'],
    ]),
  }

  it('accepts a skipper and a crew swap partway through', () => {
    expect(
      validateRp(
        [
          { sailorId: 10, role: 'skipper', races: [1, 2, 3, 4] },
          { sailorId: 11, role: 'crew', races: [1, 2] },
          { sailorId: 12, role: 'crew', races: [3, 4] },
        ],
        ctx,
      ),
    ).toEqual([])
  })

  it('rejects two skippers or too many crews in a race', () => {
    expect(
      validateRp(
        [
          { sailorId: 10, role: 'skipper', races: [1, 2] },
          { sailorId: 11, role: 'skipper', races: [2] },
        ],
        ctx,
      ),
    ).toEqual(['Race 2 has 2 skippers: Ann Lee, Bo Diaz.'])
    expect(
      validateRp(
        [
          { sailorId: 11, role: 'crew', races: [1] },
          { sailorId: 12, role: 'crew', races: [1] },
        ],
        ctx,
      ),
    ).toEqual(['Race 1 has 2 crews; the boat takes 1.'])
  })

  it('says it once when two people are down for the same races', () => {
    const both = [10, 11].map((sailorId) => ({ sailorId, role: 'skipper' as const, races: [...ctx.raceNumbers] }))
    const races = ctx.raceNumbers
    expect(validateRp(both, ctx)).toEqual([`Races ${races[0]}–${races.at(-1)} have 2 skippers: Ann Lee, Bo Diaz. Say who sailed which.`])
    expect(validateRp([both[0]!, { ...both[0]!, role: 'crew' }], ctx)).toEqual([`Ann Lee is both skipper and crew in races ${races[0]}–${races.at(-1)}.`])
  })

  it('rejects sailors off the roster, unsailed races and doubled roles', () => {
    expect(validateRp([{ sailorId: 99, role: 'skipper', races: [1] }], ctx)).toEqual([
      "Sailor 99 is not on the team's roster this season.",
    ])
    expect(validateRp([{ sailorId: 10, role: 'skipper', races: [5] }], ctx)).toEqual([
      'Race 5 has not been sailed in this division.',
    ])
    expect(
      validateRp(
        [
          { sailorId: 10, role: 'skipper', races: [1] },
          { sailorId: 10, role: 'crew', races: [1] },
        ],
        ctx,
      ),
    ).toEqual(['Ann Lee is both skipper and crew in race 1.'])
  })

  it('has no crew in singlehanded boats', () => {
    expect(validateRp([{ sailorId: 11, role: 'crew', races: [1] }], { ...ctx, crewCount: 0 })).toEqual([
      'This boat class has no crew.',
    ])
  })
})

describe('team racing RP', () => {
  const roster = new Map([[1, 'Ann'], [2, 'Bo']])
  const line = (sailorId: number, role: 'skipper' | 'crew', ...races: number[]): RpLineInput => ({ sailorId, role, races })

  it('lets someone change boats between races, but not be in two at once', () => {
    expect(inTwoBoats({ A: [line(1, 'skipper', 1, 2)], B: [line(1, 'skipper', 3), line(2, 'crew', 1)] }, roster)).toEqual([])
    expect(inTwoBoats({ A: [line(1, 'skipper', 1, 2)], C: [line(1, 'crew', 2, 3)] }, roster)).toEqual(['Ann is in boats A and C in race 2.'])
  })

  it('only takes races the team sailed', () => {
    expect(validateRp([line(1, 'skipper', 4)], { raceNumbers: [1, 2], crewCount: 1, roster, teamRacing: true })).toEqual(['Race 4 is not one this team has sailed.'])
  })
})

describe('lineupWarnings (PR 14(b))', () => {
  const ctx: LineupContext = { roster: new Map([[1, 'Ann Lee'], [2, 'Bo Diaz']]), combined: false, elsewhere: [] }
  const line = (sailorId: number, role: 'skipper' | 'crew', from: number, to: number): RpLineInput => ({
    sailorId,
    role,
    races: Array.from({ length: to - from + 1 }, (_, i) => from + i),
  })

  it('lets sailors stay in a division, swapping roles and boats as they like', () => {
    expect(lineupWarnings({ A: [line(1, 'skipper', 1, 6), line(2, 'crew', 1, 6), line(1, 'crew', 7, 9)], B: [] }, ctx)).toEqual([])
  })
  it('lets a crew move to another division once, in either role', () => {
    expect(lineupWarnings({ A: [line(1, 'crew', 1, 4)], B: [line(1, 'skipper', 5, 8)] }, ctx)).toEqual([])
    expect(lineupWarnings({ A: [line(1, 'crew', 5, 8)], B: [line(1, 'crew', 1, 4)] }, ctx)).toEqual([])
    // Divisions take turns, so B's race 4 can come after A's race 4 or 5.
    expect(lineupWarnings({ A: [line(1, 'crew', 1, 5)], B: [line(1, 'crew', 4, 8)] }, ctx)).toEqual([])
  })
  it("doesn't let a skipper move", () => {
    expect(lineupWarnings({ A: [line(1, 'skipper', 1, 4)], B: [line(1, 'crew', 5, 8)] }, ctx)).toEqual([
      "Ann Lee skippers in A, so can't sail in B afterwards (PR 14(b)(i)).",
    ])
    expect(lineupWarnings({ A: [line(1, 'skipper', 1, 8)], B: [line(1, 'skipper', 1, 8)] }, ctx)).toEqual([
      "Ann Lee skippers in A and B, so can't sail in both (PR 14(b)(i)).",
    ])
  })
  it("doesn't let a crew go back, or sail in three divisions", () => {
    expect(lineupWarnings({ A: [line(1, 'crew', 1, 3), line(1, 'crew', 10, 12)], B: [line(1, 'crew', 5, 8)] }, ctx)).toEqual([
      'Ann Lee goes back and forth between A and B. A crew can change division once (PR 14(b)(ii)).',
    ])
    expect(lineupWarnings({ A: [line(1, 'crew', 1, 3)], B: [line(1, 'crew', 5, 6)], C: [line(1, 'crew', 9, 9)] }, ctx)).toHaveLength(1)
  })
  it('counts the same race number as the same race when divisions race together', () => {
    const lines = { A: [line(1, 'crew', 1, 5)], B: [line(1, 'crew', 5, 8)] }
    expect(lineupWarnings(lines, ctx)).toEqual([])
    expect(lineupWarnings(lines, { ...ctx, combined: true })).toHaveLength(1)
  })
  it('points out anyone who also sailed for another boat or at another regatta', () => {
    const elsewhere = [{ sailorId: 1, entry: 'Huskies 2' }, { sailorId: 2, regatta: 'Oberg Trophy' }]
    expect(lineupWarnings({ A: [line(1, 'crew', 1, 2)] }, { ...ctx, elsewhere })).toEqual([
      "Ann Lee also sailed for Huskies 2 here. Nobody can sail for two of a college's teams (PR 14(b)(iii)).",
    ])
    expect(lineupWarnings({ A: [line(2, 'crew', 1, 2)] }, { ...ctx, elsewhere })).toHaveLength(1)
  })
})

describe('parseRaceList', () => {
  it('reads numbers and ranges', () => {
    expect(parseRaceList('1-4, 7')).toEqual([1, 2, 3, 4, 7])
    expect(parseRaceList('3 1 2 2')).toEqual([1, 2, 3])
  })

  it('takes an empty box or a star for every race', () => {
    expect(parseRaceList('', [1, 2, 3])).toEqual([1, 2, 3])
    expect(parseRaceList(' * ', [4, 2])).toEqual([2, 4])
    expect(parseRaceList('2', [1, 2, 3])).toEqual([2])
    expect(parseRaceList('', [])).toEqual([])
    expect(parseRaceList('1, *', [1, 2])).toBeNull()
  })

  it('rejects anything else', () => {
    expect(parseRaceList('1-')).toBeNull()
    expect(parseRaceList('4-2')).toBeNull()
    expect(parseRaceList('0')).toBeNull()
    expect(parseRaceList('a')).toBeNull()
  })
})

describe('naming', () => {
  it('numbers a team’s extra entries', () => {
    expect(nextEntryName('Huskies', [])).toBe('Huskies')
    expect(nextEntryName('Huskies', ['Huskies'])).toBe('Huskies 2')
    expect(nextEntryName('Huskies', ['Huskies', 'Huskies 3'])).toBe('Huskies 2')
  })

  it('suffixes repeated slugs', () => {
    expect(nextSlug('fall-open', [])).toBe('fall-open')
    expect(nextSlug('fall-open', ['fall-open', 'fall-open-2'])).toBe('fall-open-3')
  })
})
