import { describe, expect, it } from 'vitest'
import { boatAhead, compareSails, effectiveRotation, postedRotation, raceSails, rotatedIndex, sailsForRace, sameInEveryDivision, setIndex } from './rotation'
import { validateRotation } from '../validation/rotation'
import { rotationInput } from '../validation/schemas'

const start = (sails: string[]) => sails.map((sail, i) => ({ entryId: i + 1, sail }))
/** Entry 1's sail, entry 2's sail, … in one race. */
const row = (style: 'standard' | 'swap' | 'none', racesPerSet: number, sails: string[], race: number) => {
  const m = sailsForRace({ style, racesPerSet }, start(sails), race)
  return sails.map((_, i) => m.get(i + 1))
}

describe('compareSails', () => {
  it('sorts numbers by value, then letters', () => {
    expect(['10', '2', 'B', '1', 'A3'].sort(compareSails)).toEqual(['1', '2', '10', 'A3', 'B'])
  })
})

describe('setIndex', () => {
  it('groups races into sets', () => {
    expect([1, 2, 3, 4, 5].map((r) => setIndex(r, 2))).toEqual([0, 0, 1, 1, 2])
    expect([1, 2, 3].map((r) => setIndex(r, 1))).toEqual([0, 1, 2])
  })
})

describe('standard rotation', () => {
  const sails = ['1', '2', '3', '4']
  it('keeps the first sails for the first set', () => {
    expect(row('standard', 2, sails, 1)).toEqual(['1', '2', '3', '4'])
    expect(row('standard', 2, sails, 2)).toEqual(['1', '2', '3', '4'])
  })
  it('moves every team up one sail each set, the last wrapping to the first', () => {
    expect(row('standard', 2, sails, 3)).toEqual(['2', '3', '4', '1'])
    expect(row('standard', 2, sails, 5)).toEqual(['3', '4', '1', '2'])
    expect(row('standard', 1, sails, 5)).toEqual(['1', '2', '3', '4'])
  })
  it('moves through the sorted sails, whatever their numbers', () => {
    expect(row('standard', 1, ['14', '9', '11'], 2)).toEqual(['9', '11', '14'])
  })
})

describe('direct swap', () => {
  const sails = ['1', '2', '3', '4', '5', '6']
  it('moves even sails up one and odd sails down one', () => {
    expect(row('swap', 2, sails, 3)).toEqual(['6', '3', '2', '5', '4', '1'])
  })
  it('keeps going in the same direction, so every team sails every boat', () => {
    const seen = new Map<number, Set<string>>()
    for (let race = 1; race <= sails.length; race++) {
      const r = row('swap', 1, sails, race)
      expect(new Set(r).size).toBe(sails.length) // never two teams in one boat
      r.forEach((s, i) => seen.set(i, (seen.get(i) ?? new Set()).add(s!)))
    }
    for (const boats of seen.values()) expect(boats.size).toBe(sails.length)
  })
  it('falls back to standard with an odd number of teams', () => {
    expect(row('swap', 1, ['1', '2', '3'], 2)).toEqual(['2', '3', '1'])
  })
})

describe('no rotation', () => {
  it('keeps every team in its boat', () => {
    expect(row('none', 1, ['1', '2', '3'], 7)).toEqual(['1', '2', '3'])
    expect(rotatedIndex('none', 2, 3, 5)).toBe(2)
  })
})

describe('effectiveRotation', () => {
  it('defaults to sails 1 to n in the given (alphabetical) order, shared by divisions', () => {
    const r = effectiveRotation(null, [30, 10, 20], 2, false)
    expect(r).toMatchObject({ style: 'standard', racesPerSet: 2, source: 'default' })
    expect(r.divisions[0]!.sails).toEqual([
      { entryId: 30, sail: '1' },
      { entryId: 10, sail: '2' },
      { entryId: 20, sail: '3' },
    ])
    expect(sameInEveryDivision(r)).toBe(true)
  })

  it('gives each division its own sails in combined scoring', () => {
    const r = effectiveRotation(null, [1, 2, 3], 2, true)
    expect(r.divisions.map((d) => d.sails.map((s) => s.sail))).toEqual([
      ['1', '2', '3'],
      ['4', '5', '6'],
    ])
  })

  it('keeps saved sails and gives teams added since the lowest free numbers', () => {
    const stored = {
      style: 'swap' as const,
      racesPerSet: 3,
      sails: [
        { entryId: 1, division: 'A' as const, sail: '4' },
        { entryId: 2, division: 'A' as const, sail: '1' },
        { entryId: 9, division: 'A' as const, sail: '2' }, // a removed team
      ],
    }
    const r = effectiveRotation(stored, [1, 2, 3], 1, false)
    expect(r).toMatchObject({ style: 'swap', racesPerSet: 3, source: 'saved' })
    expect(r.divisions[0]!.sails).toEqual([
      { entryId: 2, sail: '1' },
      { entryId: 3, sail: '2' },
      { entryId: 1, sail: '4' },
    ])
  })
})

describe('validateRotation', () => {
  const ctx = { entryIds: [1, 2], divisions: ['A', 'B'] as const, combined: false }
  const input = (sails: [number, 'A' | 'B', string][], style: 'standard' | 'swap' = 'standard') =>
    rotationInput.parse({ style, racesPerSet: 2, sails: sails.map(([entryId, division, sail]) => ({ entryId, division, sail })) })

  it('accepts a full rotation', () => {
    expect(validateRotation(input([[1, 'A', '1'], [2, 'A', '2'], [1, 'B', '1'], [2, 'B', '2']]), { ...ctx, divisions: ['A', 'B'] })).toEqual([])
  })
  it('needs every team in every division', () => {
    expect(validateRotation(input([[1, 'A', '1'], [2, 'A', '2']]), { ...ctx, divisions: ['A', 'B'] })).toContain(
      'Give every team a sail in every division.',
    )
  })
  it('rejects a sail used twice in a division, ignoring case', () => {
    const errors = validateRotation(input([[1, 'A', 'x1'], [2, 'A', 'X1']]), { ...ctx, divisions: ['A'] })
    expect(errors).toContain('Sail X1 is used twice in division A.')
  })
  it('needs different sails per division in combined scoring', () => {
    const errors = validateRotation(input([[1, 'A', '1'], [2, 'A', '2'], [1, 'B', '1'], [2, 'B', '3']]), {
      ...ctx,
      divisions: ['A', 'B'],
      combined: true,
    })
    expect(errors[0]).toMatch(/^Sail 1 is in A and B/)
  })
  it('needs an even number of teams for a direct swap', () => {
    const errors = validateRotation(input([[1, 'A', '1'], [2, 'A', '2'], [3, 'A', '3']], 'swap'), {
      entryIds: [1, 2, 3],
      divisions: ['A'],
      combined: false,
    })
    expect(errors).toEqual(['Direct swap needs an even number of teams (there are 3).'])
  })
})

describe('a rotation posted on techscore', () => {
  // Boats change when the divisions switch, and entry 2 is given a spare boat for race 4.
  const posted = {
    description: 'Rotate into the next boat in the sequence every 2 races, and when switching divisions.',
    boats: [
      { entryId: 1, division: 'A' as const, sails: ['1', '1', '3', '3'], colors: ['#080', '#080', '#f80', '#f80'] },
      { entryId: 2, division: 'A' as const, sails: ['2', '2', '4', 'UW11'], colors: null },
      { entryId: 1, division: 'B' as const, sails: ['2', '2', '4', '4'], colors: null },
      { entryId: 2, division: 'B' as const, sails: ['3', '3', null, '1'], colors: null },
    ],
  }
  const r = postedRotation(posted, [1, 2], 2, false)

  it('gives the sails as posted, not worked out', () => {
    expect(r.source).toBe('techscore')
    expect([...raceSails(r, 4).get('A')!]).toEqual([[1, '3'], [2, 'UW11']])
    expect([...raceSails(r, 3).get('B')!]).toEqual([[1, '4']])
    expect(raceSails(r, 5).get('A')!.size).toBe(0)
    expect(sameInEveryDivision(r)).toBe(false)
  })
  it('finds the next boat and the one after', () => {
    expect(boatAhead(r, 'A', 1, 1)).toEqual({ race: 1, sail: '1', color: '#080', then: { race: 3, sail: '3' } })
    expect(boatAhead(r, 'A', 1, 3)).toEqual({ race: 3, sail: '3', color: '#f80', then: null })
    expect(boatAhead(r, 'B', 2, 3)).toBeNull()
    expect(boatAhead(r, 'A', 1, 5)).toBeNull()
  })
})

describe('boatAhead on a rotation set here', () => {
  const at = (style: 'standard' | 'none') =>
    effectiveRotation({ style, racesPerSet: 2, sails: ['1', '2', '3'].map((sail, i) => ({ entryId: i + 1, division: 'A' as const, sail })) }, [1, 2, 3], 1, false)
  it('looks one set ahead', () => {
    expect(boatAhead(at('standard'), 'A', 3, 2)).toEqual({ race: 2, sail: '3', color: null, then: { race: 3, sail: '1' } })
    expect(boatAhead(at('none'), 'A', 3, 2)).toEqual({ race: 2, sail: '3', color: null, then: null })
  })
})
