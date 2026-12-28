import { describe, expect, it } from 'vitest'
import { alternateSides, inFlights, roundRobin, type Pairing } from './teamSchedule'

const teams = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const key = ([a, b]: Pairing) => [a, b].sort((x, y) => x - y).join(':')
const SIZES = Array.from({ length: 23 }, (_, i) => i + 2)

describe('a round robin', () => {
  it.each(SIZES)('has every pair of %i teams once, and nobody twice in a round', (n) => {
    const rounds = roundRobin(teams(n))
    expect(rounds.flat()).toHaveLength((n * (n - 1)) / 2)
    expect(new Set(rounds.flat().map(key)).size).toBe((n * (n - 1)) / 2)
    for (const round of rounds) expect(new Set(round.flat()).size).toBe(round.length * 2)
  })

  it.each(SIZES)('has each of %i teams first as often as second, give or take one', (n) => {
    const races = roundRobin(teams(n)).flat()
    for (const t of teams(n)) {
      const first = races.filter(([a]) => a === t).length
      const second = races.filter(([, b]) => b === t).length
      expect(Math.abs(first - second)).toBeLessThanOrEqual(n % 2 ? 0 : 1)
    }
  })

  it('needs two teams', () => {
    expect(roundRobin([])).toEqual([])
    expect(roundRobin([1])).toEqual([])
    expect(roundRobin([1, 2])).toEqual([[[1, 2]]])
  })
})

describe('flights', () => {
  it.each(SIZES.flatMap((n) => [1, 2, 3, 4].map((size) => [n, size] as const)))('put %i teams on %i courses with nobody in two boats', (n, size) => {
    const races = roundRobin(teams(n)).flat()
    const flights = inFlights(races, size)
    expect(flights.flat().map(key).sort()).toEqual(races.map(key).sort())
    for (const f of flights) expect(new Set(f.flat()).size).toBe(f.length * 2)
    // As many boats out as the teams allow, but for a flight or two at the end.
    const best = Math.ceil(races.length / Math.min(size, Math.floor(n / 2)))
    expect(flights.length).toBeLessThanOrEqual(best + 2)
  })

  it.each([[12, 3], [12, 2], [16, 4], [16, 3], [6, 1]])('give %i teams on %i courses a break after at most three in a row', (n, size) => {
    const flights = inFlights(roundRobin(teams(n)).flat(), size)
    for (const t of teams(n)) {
      let run = 0
      for (const f of flights) expect((run = f.flat().includes(t) ? run + 1 : 0)).toBeLessThanOrEqual(3)
    }
  })
})

it('changes sides when teams meet again', () => {
  expect(alternateSides([[1, 2], [3, 4], [5, 6]], [[1, 2], [4, 3]])).toEqual([[2, 1], [3, 4], [5, 6]])
  expect(alternateSides([[1, 2]], [[1, 2], [2, 1]])).toEqual([[1, 2]])
})
