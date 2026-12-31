import { describe, expect, it } from 'vitest'
import { graphDays, graphYears, placeOn, placesByDay, rankingKey, stretches } from './rankingGraph'

describe('graphYears', () => {
  it('goes back a year unless asked for more', () => {
    expect([undefined, '1', '2', 'x', ['4']].map((y) => graphYears('open', y))).toEqual(['1', '1', '1', '1', '1'])
    expect(graphYears('open', '4')).toBe('4')
  })
  it('only has every year for teams', () => {
    expect(graphYears('women-team-racing', 'all')).toBe('all')
    expect(graphYears('skippers', 'all')).toBe('4')
    expect(graphYears('pairs', 'all')).toBe('4')
  })
})

describe('graphDays', () => {
  const days = ['2019-05-07', '2022-10-04', '2022-11-22', '2025-10-07', '2025-10-14', '2025-11-18', '2026-02-03', '2026-02-10', '2026-05-26', '2026-10-06', '2026-10-13']
  it('has every ranking of the last year', () => {
    expect(graphDays(days, '2026-10-13', '1')).toEqual(['2025-10-14', '2025-11-18', '2026-02-03', '2026-02-10', '2026-05-26', '2026-10-06', '2026-10-13'])
  })
  it('has the last of each month in 4 years', () => {
    expect(graphDays(days, '2026-10-13', '4')).toEqual(['2022-11-22', '2025-10-14', '2025-11-18', '2026-02-10', '2026-05-26', '2026-10-13'])
  })
  it('has the last of each season in all of them', () => {
    expect(graphDays(days, '2026-10-13', 'all')).toEqual(['2019-05-07', '2022-11-22', '2025-11-18', '2026-05-26', '2026-10-13'])
  })
  it('ends on the day asked for, even in the middle of a month', () => {
    expect(graphDays(days, '2026-02-03', '4').at(-1)).toBe('2026-02-03')
    expect(graphDays(days, '2025-10-07', 'all').at(-1)).toBe('2025-10-07')
  })
})

describe('a line', () => {
  const days = ['a', 'b', 'c', 'd', 'e', 'f']
  const line = placesByDay(days, [
    { day: 'b', place: 3 },
    { day: 'c', place: 2 },
    { day: 'e', place: 7 },
  ])
  it('goes from the first day with a place to the last', () => {
    expect(line).toEqual({ start: 1, places: [3, 2, null, 7] })
    expect(days.map((_, i) => placeOn(line, i))).toEqual([null, 3, 2, null, 7, null])
  })
  it('breaks where there was no place', () => {
    expect(stretches(line)).toEqual([[{ i: 1, place: 3 }, { i: 2, place: 2 }], [{ i: 4, place: 7 }]])
  })
  it('is told apart by its sailors, or its team', () => {
    const team = { slug: 'yale', schoolName: 'Yale' }
    expect(rankingKey({ team, sailors: [] })).toBe('yale')
    expect(rankingKey({ team, sailors: [{ slug: 'a-lee', name: 'A Lee' }, { slug: 'b-cho', name: 'B Cho' }] })).toBe('a-lee/b-cho')
  })
})
