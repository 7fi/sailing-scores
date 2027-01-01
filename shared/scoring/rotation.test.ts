import { describe, expect, it } from 'vitest'
import { boatAhead, compareSails, effectiveRotation, fleetName, movesBefore, postedColors, postedRotation, raceSails, sailColor, rotatedIndex, sailsForRace, sameInEveryDivision, setIndex, type RotationStyle, type TwoFleets } from './rotation'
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
    expect(boatAhead(r, 'A', 1, 1)).toEqual({ race: 1, sail: '1', color: '#080', fleet: null, then: { race: 3, sail: '3', fleet: null } })
    expect(boatAhead(r, 'A', 1, 3)).toEqual({ race: 3, sail: '3', color: '#f80', fleet: null, then: null })
    expect(boatAhead(r, 'B', 2, 3)).toBeNull()
    expect(boatAhead(r, 'A', 1, 5)).toBeNull()
  })
})

describe('boatAhead on a rotation set here', () => {
  const at = (style: 'standard' | 'none') =>
    effectiveRotation({ style, racesPerSet: 2, sails: ['1', '2', '3'].map((sail, i) => ({ entryId: i + 1, division: 'A' as const, sail })) }, [1, 2, 3], 1, false)
  it('looks one set ahead', () => {
    expect(boatAhead(at('standard'), 'A', 3, 2)).toEqual({ race: 2, sail: '3', color: null, fleet: null, then: { race: 3, sail: '1', fleet: null } })
    expect(boatAhead(at('none'), 'A', 3, 2)).toEqual({ race: 2, sail: '3', color: null, fleet: null, then: null })
  })
})

describe('two fleets', () => {
  // Three teams: A starts in FJs 1 to 3 and B in 420s 11 to 13.
  const at = (twoFleets: TwoFleets, style: RotationStyle = 'standard', divisions = 2, combined = false) =>
    effectiveRotation(
      {
        style,
        racesPerSet: 2,
        twoFleets,
        sails: [1, 2, 3].flatMap((entryId) => [
          { entryId, division: 'A' as const, sail: String(entryId) },
          { entryId, division: 'B' as const, sail: String(10 + entryId) },
        ]),
      },
      [1, 2, 3],
      divisions,
      combined,
    )
  const names: [string, string] = ['FJ', '420']
  const sails = (r: ReturnType<typeof at>, division: 'A' | 'B', races: number) =>
    Array.from({ length: races }, (_, i) => raceSails(r, i + 1).get(division)!.get(1))

  it('switches after the races given, going on where the other division would have been', () => {
    const r = at({ names, every: null, after: [4] })
    expect(sails(r, 'A', 6)).toEqual(['1', '1', '2', '2', '13', '13'])
    expect(sails(r, 'B', 6)).toEqual(['11', '11', '12', '12', '3', '3'])
    expect([1, 4, 5].map((n) => fleetName(r, 'A', n))).toEqual(['FJ', 'FJ', '420'])
    expect(fleetName(r, 'B', 5)).toBe('FJ')
  })
  it('starts a new set after a switch, so that nobody gets a boat for one race', () => {
    const r = at({ names, every: null, after: [3] })
    expect(sails(r, 'A', 6)).toEqual(['1', '1', '2', '13', '13', '11'])
    expect([3, 4, 5, 6].map((n) => movesBefore(n, r))).toEqual([1, 2, 2, 3])
  })
  it('switches every so many races, and back again', () => {
    expect(sails(at({ names, every: 2, after: [] }), 'A', 6)).toEqual(['1', '1', '12', '12', '3', '3'])
  })
  it('only trades boats with the other division when teams keep theirs', () => {
    expect(sails(at({ names, every: 2, after: [] }, 'none'), 'A', 6)).toEqual(['1', '1', '11', '11', '1', '1'])
  })
  it('stays put until the day is over', () => {
    const r = at({ names, every: null, after: [] }, 'none')
    expect(sails(r, 'A', 9)).toEqual(Array(9).fill('1'))
    expect(boatAhead(r, 'A', 1, 3)).toMatchObject({ fleet: 'FJ', then: null })
    expect(boatAhead(at({ names, every: null, after: [8] }, 'none'), 'A', 1, 3)).toMatchObject({ fleet: 'FJ', then: { race: 9, sail: '11', fleet: '420' } })
  })
  it('never puts two teams in one boat', () => {
    for (const style of ['standard', 'swap', 'none'] as const) {
      const r = at({ names, every: 3, after: [] }, style)
      for (let race = 1; race <= 20; race++) {
        const all = [...raceSails(r, race).values()].flatMap((m) => [...m.values()])
        expect(new Set(all).size).toBe(6)
      }
    }
  })
  it('tells a boat of one fleet from the same number in the other', () => {
    const r = effectiveRotation({ style: 'none', racesPerSet: 2, twoFleets: { names, every: 2, after: [] }, sails: [] }, [1, 2], 2, false)
    expect(sameInEveryDivision(r)).toBe(false)
    expect(boatAhead(r, 'B', 1, 1)).toMatchObject({ sail: '1', fleet: '420', then: { race: 3, sail: '1', fleet: 'FJ' } })
  })
  it('needs two divisions that race apart', () => {
    expect(at({ names, every: 2, after: [] }, 'standard', 1).twoFleets).toBeNull()
    expect(at({ names, every: 2, after: [] }, 'standard', 2, true).twoFleets).toBeNull()
    const input = { style: 'none' as const, racesPerSet: 2, twoFleets: { names: ['FJ', 'fj'] as [string, string], every: 2, after: [] }, sails: [{ entryId: 1, division: 'A' as const, sail: '1' }] }
    expect(validateRotation(input, { entryIds: [1], divisions: ['A'], combined: false })).toEqual(['Two fleets need two divisions that race apart.', 'Give the two fleets different names.'])
  })
})

describe('sail colors', () => {
  const stored = { style: 'standard' as const, racesPerSet: 1, sails: ['1', '2', '3'].map((sail, i) => ({ entryId: i + 1, division: 'A' as const, sail })) }
  const color = (r: ReturnType<typeof effectiveRotation>, division: 'A' | 'B', race: number, entryId = 1) => sailColor(r, division, entryId, race, raceSails(r, race).get(division)?.get(entryId))

  it('go with the sail, whoever has it', () => {
    const r = effectiveRotation({ ...stored, colors: [{ 1: '#dc2626', 2: '#2563eb' }] }, [1, 2, 3], 2, false)
    expect([1, 2, 3, 4].map((race) => color(r, 'A', race))).toEqual(['#dc2626', '#2563eb', null, '#dc2626'])
    expect(color(r, 'B', 2)).toBe('#2563eb')
    expect(boatAhead(r, 'A', 1, 2)).toMatchObject({ sail: '2', color: '#2563eb' })
  })

  it('tell the same number apart in two fleets', () => {
    const sails = (['A', 'B'] as const).flatMap((division) => ['1', '2'].map((sail, i) => ({ entryId: i + 1, division, sail })))
    const twoFleets: TwoFleets = { names: ['FJ', '420'], every: 1, after: [] }
    const r = effectiveRotation({ style: 'none', racesPerSet: 2, twoFleets, sails, colors: [{ 1: '#dc2626' }, { 1: '#16a34a' }] }, [1, 2], 2, false)
    expect([1, 2].map((race) => [color(r, 'A', race), color(r, 'B', race)])).toEqual([['#dc2626', '#16a34a'], ['#16a34a', '#dc2626']])
  })

  it('come along when a scorer changes a rotation from techscore', () => {
    const boats = [{ entryId: 1, division: 'A' as const, sails: ['1', null, '2'], colors: ['#f00', null, '#add8e6'] }, { entryId: 2, division: 'A' as const, sails: ['3'], colors: null }]
    expect(postedColors({ description: null, boats })).toEqual({ 1: '#ff0000', 2: '#add8e6' })
  })
})
