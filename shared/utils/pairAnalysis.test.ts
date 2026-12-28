import { describe, expect, it } from 'vitest'
import { SPREAD, analyzePairs, type PairOuting } from './pairAnalysis'

let regatta = 0
const outing = (skipper: number, crew: number, share: number, more: Partial<PairOuting> = {}): PairOuting => ({
  skipper, crew, share, regattaId: ++regatta, year: 2026, races: 10, place: 1 + (1 - share) * 17, fleet: 18, strength: 1700, ...more,
})
const times = (n: number, make: () => PairOuting) => Array.from({ length: n }, make)
const analyze = (outings: PairOuting[], skipper: number, crew: number) => analyzePairs(outings, [{ skipper, crew }], 2026)[0]!

/** Skippers 1 and 2, crews 11 and 12: everyone sails with everyone, and all beat half the fleet. */
const even = [
  ...times(6, () => outing(1, 11, 0.5)),
  ...times(6, () => outing(1, 12, 0.5)),
  ...times(6, () => outing(2, 11, 0.5)),
  ...times(6, () => outing(2, 12, 0.5)),
]

describe('analyzePairs', () => {
  it('says how they did together, and each with others, as it was', () => {
    const outings = [outing(1, 11, 0.8, { races: 6 }), outing(1, 11, 0.5, { races: 3 }), outing(1, 12, 0.4), outing(2, 11, 0.3, { races: 5 }), outing(2, 11, 0.6, { races: 5 })]
    const r = analyze(outings, 1, 11)
    expect(r).toMatchObject({ races: 9, regattas: 2, fleet: 18 })
    expect(r.share).toBeCloseTo((0.8 * 6 + 0.5 * 3) / 9)
    expect(r.skipperOthers).toEqual({ races: 10, share: 0.4 })
    expect(r.crewOthers!.races).toBe(10)
    expect(r.crewOthers!.share).toBeCloseTo(0.45)
  })

  it('finds no difference when there is none', () => {
    for (const p of analyzePairs(even, [{ skipper: 1, crew: 11 }, { skipper: 2, crew: 12 }], 2026)) {
      expect(p.effect).toBeCloseTo(0, 5)
      expect(p.expected).toBeCloseTo(0.5, 2)
      expect(p.low).toBeLessThan(0)
      expect(p.high).toBeGreaterThan(0)
    }
  })

  it('leans towards a pair that does better than both do with others, more so with more races', () => {
    const better = (n: number) => analyze([...even.filter((o) => !(o.skipper === 1 && o.crew === 11)), ...times(n, () => outing(1, 11, 0.7))], 1, 11)
    const [few, many] = [better(1), better(20)]
    expect(few.effect).toBeGreaterThan(0)
    expect(many.effect).toBeGreaterThan(few.effect * 2)
    expect(many.high - many.low).toBeLessThan(few.high - few.low)
    // Far less than the 20 boats in 100 it looks like: pairs hardly ever differ that much.
    expect(many.effect).toBeLessThan(0.08)
  })

  it('is surer of what to expect from people who have raced more', () => {
    const [known, fresh] = analyzePairs([...even, outing(3, 13, 0.5)], [{ skipper: 1, crew: 11 }, { skipper: 3, crew: 13 }], 2026)
    expect(known!.expectedMargin).toBeLessThan(0.08)
    expect(fresh!.expectedMargin).toBeGreaterThan(known!.expectedMargin * 1.5)
  })

  it("isn't fooled by one great weekend", () => {
    const r = analyze([...even, outing(1, 13, 1, { races: 3 }), ...times(6, () => outing(2, 13, 0.5))], 1, 13)
    expect(r.share).toBe(1)
    expect(r.effect).toBeLessThan(0.01)
    expect(r.low).toBeLessThan(0)
  })

  it("doesn't hold it against a pair that they're sent to harder regattas", () => {
    const hard = (o: PairOuting): PairOuting => ({ ...o, share: 0.5 - 0.194, strength: 1900 })
    const r = analyze(even.map((o) => (o.skipper === 1 && o.crew === 11 ? hard(o) : o)), 1, 11)
    expect(r.share).toBeCloseTo(0.306)
    expect(r.effect).toBeCloseTo(0, 3)
  })

  it("puts a skipper's better year down to the skipper", () => {
    // Skipper 1 was new in 2023 and is good now, with a new crew. Everyone else is as before.
    const outings = [
      ...times(8, () => outing(1, 11, 0.4, { year: 2023 })),
      ...times(4, () => outing(1, 12, 0.6)),
      ...times(4, () => outing(1, 13, 0.6)),
      ...times(6, () => outing(2, 12, 0.5)),
      ...times(6, () => outing(2, 13, 0.5)),
    ]
    const now = analyze(outings, 1, 12)
    expect(now.effect).toBeLessThan(0.012)
    expect(now.expected).toBeGreaterThan(0.52)
  })

  it('can say what to expect of two who have never raced together', () => {
    const strong = [...even, ...times(10, () => outing(3, 14, 0.9)), ...times(10, () => outing(3, 15, 0.9))]
    const r = analyze(strong, 3, 11)
    expect(r).toMatchObject({ races: 0, regattas: 0, share: null, place: null })
    expect(r.effect).toBeCloseTo(0)
    expect(r.high).toBeCloseTo(1.2816 * SPREAD.pair)
    expect(r.expected).toBeGreaterThan(0.75)
  })

  it('has nothing to go by without results', () => {
    const r = analyzePairs([], [{ skipper: 1, crew: 11 }], 2026)[0]!
    expect(r).toMatchObject({ races: 0, effect: 0, expected: 0.5, skipperOthers: null, crewOthers: null })
    expect(analyzePairs([], [], 2026)).toEqual([])
  })
})
