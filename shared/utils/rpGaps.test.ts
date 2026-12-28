import { describe, expect, it } from 'vitest'
import type { Division } from '../scoring/types'
import { asksForRp, missingText, rpMissing, type RaceAboard } from './rpGaps'

const races = (division: Division, numbers: number[], skipper: boolean, crew: boolean): RaceAboard[] => numbers.map((number) => ({ division, number, skipper, crew }))
const fleet = { divisions: 2, teamRacing: false }

describe('rpMissing', () => {
  it('finds nothing when everyone is named, or before the first race', () => {
    expect(rpMissing(races('A', [1, 2], true, true))).toBeNull()
    expect(rpMissing([])).toBeNull()
  })
  it('puts together the races that miss the same person', () => {
    const missing = rpMissing([...races('B', [1, 2, 3, 4], true, true), ...races('B', [8, 5, 7, 6], true, false), ...races('A', [3], false, true), ...races('A', [1, 2], true, true)])!
    expect(missing.gaps).toEqual([{ division: 'A', who: 'skipper', races: [3] }, { division: 'B', who: 'crew', races: [5, 6, 7, 8] }])
    expect(missingText(missing, fleet)).toBe('A skipper, race 3; B crew, races 5–8')
  })
  it('says when nobody is named at all', () => {
    expect(missingText(rpMissing([...races('A', [1, 2], false, false), ...races('B', [1], false, false)])!, fleet)).toBe('nobody yet')
    expect(missingText(rpMissing([...races('A', [1, 2], true, true), ...races('B', [1, 2], false, false)])!, fleet)).toBe('B skipper and crew, races 1–2')
  })
  it('names team racing boats, and leaves out the only division', () => {
    const missing = rpMissing([...races('C', [2, 4], true, false), ...races('A', [2], true, true)])!
    expect(missingText(missing, { divisions: 3, teamRacing: true })).toBe('boat C crew, races 2, 4')
    expect(missingText(rpMissing([...races('A', [1], true, true), ...races('A', [2], false, true)])!, { divisions: 1, teamRacing: false })).toBe('skipper, race 2')
  })
})

describe('asksForRp', () => {
  const [here, there] = [{ endDate: '2026-11-08', scoredHere: true }, { endDate: '2026-11-08', scoredHere: false }]
  it('starts on the last day', () => {
    expect(asksForRp(here, '2026-11-07')).toBe(false)
    expect(asksForRp(here, '2026-11-08')).toBe(true)
    expect(asksForRp(there, '2026-11-08')).toBe(true)
  })
  it("doesn't nag while RP may be on its way from techscore", () => {
    expect(asksForRp(there, '2026-11-09')).toBe(false)
    expect(asksForRp(there, '2026-11-10')).toBe(false)
    expect(asksForRp(there, '2026-11-11')).toBe(true)
    expect(asksForRp(here, '2026-11-09')).toBe(true)
  })
})
