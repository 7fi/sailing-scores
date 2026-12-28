import { describe, expect, it } from 'vitest'
import { sameLineup } from './lastLineup'

const line = (division: 'A' | 'B', role: 'skipper' | 'crew', sailorId: number, races: number) => ({ division, role, sailorId, races, name: `Sailor ${sailorId}` })
const all = (...ids: number[]) => ({ divisions: ['A', 'B'] as ('A' | 'B')[], crewCount: 1, roster: new Set(ids) })
const text = (r: ReturnType<typeof sameLineup>) => r.seats.map((s) => `${s.division}${s.role[0]}${s.sailorId}`).join(' ')

describe('sameLineup', () => {
  const last = [line('A', 'skipper', 1, 10), line('A', 'crew', 2, 7), line('A', 'crew', 3, 3), line('B', 'skipper', 4, 10), line('B', 'crew', 5, 10)]

  it('puts whoever sailed most of the races in each seat', () => {
    expect(text(sameLineup(last, all(1, 2, 3, 4, 5)))).toBe('As1 Ac2 Bs4 Bc5')
  })
  it('leaves out who is not on the roster, without giving their seat to someone else', () => {
    const r = sameLineup(last, all(1, 3, 4, 5))
    expect(text(r)).toBe('As1 Bs4 Bc5')
    expect(r.leftOut).toEqual(['Sailor 2'])
  })
  it('gives a sailor who moved about one seat', () => {
    const r = sameLineup([line('A', 'crew', 1, 4), line('B', 'skipper', 1, 6), line('A', 'crew', 2, 3)], all(1, 2))
    expect(text(r)).toBe('Ac2 Bs1')
  })
  it('fits the crews of this boat', () => {
    expect(text(sameLineup(last, { ...all(1, 2, 3, 4, 5), crewCount: 2 }))).toBe('As1 Ac2 Ac3 Bs4 Bc5')
    expect(text(sameLineup(last, { ...all(1, 2, 3, 4, 5), crewCount: 0 }))).toBe('As1 Bs4')
    expect(text(sameLineup(last, { ...all(1, 2, 3, 4, 5), crewCount: null }))).toBe('As1 Ac2 Bs4 Bc5')
  })
  it('ignores divisions that have not raced yet', () => {
    expect(text(sameLineup(last, { ...all(1, 2, 3, 4, 5), divisions: ['A'] }))).toBe('As1 Ac2')
  })
})
