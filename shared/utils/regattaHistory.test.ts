import { describe, expect, it } from 'vitest'
import type { RegattaEdition } from '../types/api'
import { otherNamesOf, resultsOf, teamHistories } from './regattaHistory'

const year = (season: string, places: [name: string, position: number][]): RegattaEdition => ({
  season, slug: 'it', name: 'It', startDate: `20${season.slice(1)}-10-01`, venue: null, divisionCount: 1, strength: null,
  results: places.map(([name, position]) => ({ team: { slug: name.split(' ')[0]!.toLowerCase(), schoolName: name.split(' ')[0]! }, name, position })),
})

describe('teamHistories', () => {
  const editions = [
    year('f26', [['Brown 1', 1], ['Yale', 2], ['Brown 2', 3], ['Tufts', 4]]),
    year('f25', [['Yale', 1], ['Tufts', 2], ['Brown', 5]]),
    year('f24', [['Yale', 1], ['Tufts', 3], ['MIT', 2]]),
  ]
  const of = (slug: string) => teamHistories(editions).find((t) => t.team.slug === slug)

  it('adds up how each team did', () => {
    expect(of('yale')).toMatchObject({ sailed: 3, wins: 2, topThree: 3, best: 1, bestIn: 'f25' })
    expect(of('yale')!.average).toBeCloseTo(4 / 3)
  })

  it("counts a school's best boat in a year with several", () => {
    expect(of('brown')).toMatchObject({ sailed: 2, wins: 1, topThree: 1, average: 3 })
    expect(resultsOf(editions[0]!, 'brown').map((r) => r.name)).toEqual(['Brown 1', 'Brown 2'])
  })

  it('puts the most wins first, then the top threes, then the better average', () => {
    expect(teamHistories(editions).map((t) => t.team.slug)).toEqual(['yale', 'brown', 'tufts', 'mit'])
  })
})

describe('otherNamesOf', () => {
  it("lists what it was called, and doesn't count the year as a name", () => {
    const named = ['Hoyt Trophy', 'Sherman Hoyt Trophy', '2024 Sherman Hoyt Trophy', 'The 12th Annual Hoyt Trophy Regatta', 'Brown Fall Invite', 'Sherman Hoyt Trophy'].map((name, i) => ({ ...year(`f2${6 - i}`, []), name }))
    expect(otherNamesOf('Hoyt Trophy', named)).toEqual(['Sherman Hoyt Trophy', 'Brown Fall Invite'])
    expect(otherNamesOf('Brown Fall Invite', named)).toEqual(['Sherman Hoyt Trophy', 'Hoyt Trophy'])
    expect(otherNamesOf('Hoyt Trophy', named.slice(0, 1))).toEqual([])
  })
})
