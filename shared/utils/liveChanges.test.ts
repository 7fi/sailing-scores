import { describe, expect, it } from 'vitest'
import type { StandingRow, TeamRacing } from '../types/api'
import { FORGET_AFTER, KEEP_REGATTAS, NEW_FOR, anyChange, changesText, compare, look, racesSailed, regattaState, tidy, type RegattaState } from './liveChanges'

const state = (races: RegattaState['races'], teams: [number | null, string][], final = false): RegattaState => ({
  final,
  races,
  teams: Object.fromEntries(teams.map((t, i) => [i + 1, t])),
})
const before = state({ A: [1, 2], B: [1, 2] }, [[1, '10'], [2, '12'], [3, '15']])

describe('racesSailed', () => {
  const race = (division: 'A' | 'B', number: number) => ({ id: 0, division, number, counted: true })
  it('is by division, or one list for one division', () => {
    expect(racesSailed({ divisionCount: 2 }, { races: [race('A', 1), race('A', 2), race('B', 1)] })).toEqual({ A: [1, 2], B: [1] })
    expect(racesSailed({ divisionCount: 1 }, { races: [race('A', 1)] })).toEqual({ '': [1] })
  })
  it('leaves out team races still to sail', () => {
    const races = [
      { number: 1, result: 'team1' },
      { number: 2, result: null },
    ] as TeamRacing['races']
    expect(racesSailed({ divisionCount: 3 }, { rounds: [], races, penalties: [] })).toEqual({ '': [1] })
  })
})

describe('regattaState', () => {
  it('has each entry’s place, and its points or record', () => {
    const rows = [
      { entryId: 7, position: 1, points: 12 },
      { entryId: 8, position: null, points: null },
      { entryId: 9, position: 2, points: null, record: { wins: 3, losses: 1, ties: 0 } },
    ] as StandingRow[]
    expect(regattaState({ status: 'in_progress' }, rows, {}).teams).toEqual({ 7: [1, '12'], 8: [null, ''], 9: [2, '3-1-0'] })
  })
})

describe('compare', () => {
  it('finds nothing in the same state', () => {
    expect(anyChange(compare(before, structuredClone(before)))).toBe(false)
  })
  it('finds races added and places moved', () => {
    const c = compare(before, state({ A: [1, 2, 3], B: [1, 2, 3] }, [[2, '20'], [1, '16'], [3, '21']]))
    expect(c).toEqual({ races: { A: [3], B: [3] }, moved: { 1: -1, 2: 1 }, corrected: 0, final: false })
    expect(changesText(c)).toBe('race 3 in A and B, 2 teams moved')
  })
  it('tells a correction from a race', () => {
    const c = compare(before, state(before.races, [[1, '10'], [2, '13'], [3, '15']]))
    expect(changesText(c)).toBe('scores changed for 1 team')
  })
  it("doesn't call a first place, or a team that's new, a move", () => {
    const c = compare(state({}, [[null, '']]), state({ A: [1] }, [[1, '1'], [2, '2']]))
    expect(c.moved).toEqual({})
    expect(changesText(c)).toBe('race 1 in A')
  })
  it('notices that it is over', () => {
    const c = compare(before, { ...before, final: true })
    expect(anyChange(c)).toBe(true)
    expect(changesText(c)).toBe('')
  })
})

describe('changesText', () => {
  const text = (races: Record<string, number[]>, moved = {}, noun?: string) => changesText({ races, moved, corrected: 0, final: false }, noun)
  it('puts divisions with the same races together', () => {
    expect(text({ A: [6, 7, 8], B: [6, 7, 8] })).toBe('races 6–8 in A and B')
    expect(text({ A: [6, 7], B: [6] })).toBe('races 6–7 in A, 6 in B')
  })
  it('names no division when there is one, and one sailor as one', () => {
    expect(text({ '': [4] }, { 1: 2 }, 'sailor')).toBe('race 4, 1 sailor moved')
  })
})

describe('look', () => {
  const minute = 60_000
  const later = state({ A: [1, 2, 3], B: [1, 2] }, [[1, '10'], [2, '12'], [3, '15']])
  const latest = state({ A: [1, 2, 3], B: [1, 2, 3] }, [[1, '10'], [2, '12'], [3, '15']])

  it('compares a first look with itself', () => {
    const kept = look(undefined, before, 0)
    expect(kept.base.state).toBe(before)
    expect(kept.last.state).toBe(before)
  })
  it('compares with what was there last time, and says when that was', () => {
    let kept = look(undefined, before, 0)
    kept = look(kept, before, 5 * minute)
    kept = look(kept, later, 300 * minute)
    expect(kept.base).toEqual({ state: before, from: 0, to: 5 * minute })
  })
  it('keeps marking what is new for a while, through a reload', () => {
    let kept = look(undefined, before, 0)
    kept = look(kept, later, 60 * minute)
    kept = look(kept, later, 61 * minute)
    expect(kept.base.state).toBe(before)
    kept = look(kept, latest, 65 * minute)
    expect(kept.base.state).toBe(before)
    kept = look(kept, latest, 65 * minute + NEW_FOR)
    expect(kept.base.state).toBe(latest)
  })
  it('starts over from what was seen when more comes after a while', () => {
    let kept = look(undefined, before, 0)
    kept = look(kept, later, 60 * minute)
    kept = look(kept, latest, 90 * minute)
    expect(kept.base.state).toBe(later)
  })
})

describe('tidy', () => {
  it('forgets old regattas and keeps the latest few', () => {
    const kept = (to: number) => look(undefined, before, to)
    const all = Object.fromEntries(Array.from({ length: KEEP_REGATTAS + 3 }, (_, i) => [`r${i}`, kept(FORGET_AFTER + i)]))
    const left = tidy({ ...all, old: kept(0) }, FORGET_AFTER + 100)
    expect(Object.keys(left)).toHaveLength(KEEP_REGATTAS)
    expect(left).not.toHaveProperty('old')
    expect(left).toHaveProperty(`r${KEEP_REGATTAS + 2}`)
  })
})
