import { describe, expect, it } from 'vitest'
import { addRecords, countedRaces, notCountedBecause, opponentOf, outcomeFor, recordChange, recordChangeText, recordText, tally, winPercent, winShare } from './teamRacing'

const race = (a: number, b: number, result: 'team1' | 'team2' | 'tie' | null) => ({ entryIds: [a, b] as [number, number], result })
const races = [race(1, 2, 'team1'), race(2, 1, 'team1'), race(3, 1, 'team2'), race(1, 3, 'tie'), race(2, 3, 'team1'), race(1, 2, null)]

describe('team race results', () => {
  it('reads a result from either side', () => {
    expect(outcomeFor(race(1, 2, 'team2'), 1)).toBe('loss')
    expect(outcomeFor(race(1, 2, 'team2'), 2)).toBe('win')
    expect(outcomeFor(race(1, 2, 'tie'), 2)).toBe('tie')
    expect(outcomeFor(race(1, 2, null), 1)).toBeNull()
    expect([opponentOf(race(1, 2, null), 1), opponentOf(race(1, 2, null), 2)]).toEqual([2, 1])
  })

  it("adds up only a team's own races that were sailed", () => {
    expect(tally(races, 1)).toEqual({ wins: 2, losses: 1, ties: 1 })
    expect(tally(races, 4)).toEqual({ wins: 0, losses: 0, ties: 0 })
    expect(addRecords([tally(races, 1), tally(races, 2)])).toEqual({ wins: 4, losses: 2, ties: 1 })
  })

  it('leaves sail-offs out of what counts', () => {
    const at = (round: number, number: number) => ({ round, number }) as never
    const racing = { rounds: [{ name: 'Round 1', counted: true }, { name: 'Sail off', counted: false }], races: [at(0, 1), at(1, 2)] }
    expect(countedRaces(racing).map((r) => r.number)).toEqual([1])
  })
})

describe('records', () => {
  it('shows ties only if there are any, and what penalties leave', () => {
    expect(recordText({ wins: 11, losses: 1, ties: 0 })).toBe('11–1')
    expect(recordText({ wins: 3, losses: 2, ties: 1 })).toBe('3–2–1')
    expect(recordText({ wins: 17.5, losses: 4, ties: 0 })).toBe('17.5–4')
    expect(recordText({ wins: -1, losses: 3, ties: 0 })).toBe('−1–3')
  })

  it('counts the share won as techscore does', () => {
    expect(winPercent({ wins: 11, losses: 1, ties: 0 })).toBe('91.7%')
    expect(winPercent({ wins: 1, losses: 1, ties: 2 })).toBe('25.0%')
    expect(winShare({ wins: 0, losses: 0, ties: 0 })).toBeNull()
    expect(winPercent({ wins: 0, losses: 0, ties: 0 })).toBe('')
  })
})

describe('recordChange', () => {
  it('reads penalties on the record, and nothing from ones in a race', () => {
    expect(recordChange('-2 wins, +2 losses')).toEqual({ wins: -2, losses: 2 })
    expect(recordChange('-0.5 wins')).toEqual({ wins: -0.5, losses: 0 })
    expect(recordChange('-1 win')).toEqual({ wins: -1, losses: 0 })
    expect(recordChange('6 points (Orig: 6)')).toEqual({ wins: 0, losses: 0 })
  })

  it('is written the way it is read', () => {
    expect(recordChangeText(2, 2)).toBe('-2 wins, +2 losses')
    expect(recordChangeText(0.5, 0)).toBe('-0.5 wins')
    expect(recordChange(recordChangeText(0.5, 1))).toEqual({ wins: -0.5, losses: 1 })
  })
})

it('says why a round is not in the records', () => {
  expect(notCountedBecause({ name: 'Round 1', counted: true })).toBeNull()
  expect(notCountedBecause({ name: 'Sail-off', counted: false })).toBe('sail-off, not in the records')
  expect(notCountedBecause({ name: 'Round 2', counted: false, ended: true })).toBe('not finished, so not in the records')
})
