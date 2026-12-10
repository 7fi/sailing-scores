import { describe, expect, it } from 'vitest'
import { nextEntryName, nextSlug } from '../utils/slug'
import { validateRaceFinishes, type FinishInput, type RaceContext } from './finishes'
import { parseRaceList, validateRp, type RpContext } from './rp'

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

describe('parseRaceList', () => {
  it('reads numbers and ranges', () => {
    expect(parseRaceList('1-4, 7')).toEqual([1, 2, 3, 4, 7])
    expect(parseRaceList('3 1 2 2')).toEqual([1, 2, 3])
    expect(parseRaceList('')).toEqual([])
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
