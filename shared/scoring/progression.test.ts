import { describe, expect, it } from 'vitest'
import { middleHalf, raceProgression } from './progression'

const races = [
  { id: 1, division: 'A' as const, number: 1, counted: true },
  { id: 2, division: 'A' as const, number: 2, counted: true },
  { id: 3, division: 'B' as const, number: 1, counted: true },
  { id: 4, division: 'B' as const, number: 2, counted: true },
  // B has sailed race 3 but A hasn't, so it doesn't count yet.
  { id: 5, division: 'B' as const, number: 3, counted: false },
]
const finish = (raceId: number, entryId: number, points: number, code: 'DNF' | null = null) => ({ raceId, entryId, points, code })

describe('raceProgression', () => {
  const out = raceProgression({
    entryIds: [1, 2],
    divisions: ['A', 'B'],
    races,
    finishes: [
      finish(1, 1, 1), finish(1, 2, 2),
      finish(2, 1, 2), finish(2, 2, 1),
      finish(3, 1, 2), finish(3, 2, 1),
      finish(4, 1, 1), finish(4, 2, 3, 'DNF'),
      finish(5, 1, 1), finish(5, 2, 2),
    ],
    penalties: [
      { entryId: 2, division: 'B', points: 20 },
      { entryId: 2, division: 'B', points: 5 },
    ],
  })

  it('orders counted races by number, then division', () => {
    expect(out.steps).toEqual([
      { number: 1, division: 'A' },
      { number: 1, division: 'B' },
      { number: 2, division: 'A' },
      { number: 2, division: 'B' },
    ])
  })

  it('records points and codes per step', () => {
    const two = out.entries.find((e) => e.entryId === 2)!
    expect(two.points).toEqual([2, 1, 1, 3])
    expect(two.codes).toEqual([null, null, null, 'DNF'])
  })

  it('sums team penalties by division', () => {
    expect(out.entries.find((e) => e.entryId === 2)!.penalties).toEqual({ B: 25 })
    expect(out.entries.find((e) => e.entryId === 1)!.penalties).toEqual({})
  })

  it('leaves a gap where no finish is recorded', () => {
    const gap = raceProgression({ entryIds: [1], divisions: ['A'], races: races.slice(0, 2), finishes: [finish(1, 1, 1)], penalties: [] })
    expect(gap.entries[0]!.points).toEqual([1, null])
  })
})

describe('middleHalf', () => {
  it('drops the best and worst quarter', () => {
    expect(middleHalf([9, 1, 2, 3, 4, 5, 6, 18])).toEqual([2, 6])
  })
  it('compares finishes as numbers', () => {
    expect(middleHalf([10, 2, 9, 1])).toEqual([1, 9])
  })
  it('handles one finish and none', () => {
    expect(middleHalf([4])).toEqual([4, 4])
    expect(middleHalf([])).toBeNull()
  })
})
