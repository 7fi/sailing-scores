import { describe, expect, it } from 'vitest'
import { normalizeForMatch, rankMatches } from './match'

const teams = [
  { label: 'Boston College', keywords: 'boston-college', detail: 'NEISA' },
  { label: 'Boston University', keywords: 'boston-university', detail: 'NEISA' },
  { label: 'Northeastern', keywords: 'northeastern', detail: 'NEISA' },
  { label: 'U of Central Florida', keywords: 'university-of-central-florida', detail: 'SAISA' },
  { label: "St. Mary's", keywords: 'st-marys', detail: 'MAISA' },
  { label: 'Old Dominion', keywords: 'old-dominion', detail: 'MAISA' },
]
const labels = (q: string) => rankMatches(teams, q).map((t) => t.label)

describe('normalizeForMatch', () => {
  it('drops case, accents and punctuation', () => {
    expect(normalizeForMatch("St. Mary's")).toBe('st marys')
    expect(normalizeForMatch('Université Laval')).toBe('universite laval')
  })
})

describe('rankMatches', () => {
  it('returns everything for an empty query', () => {
    expect(rankMatches(teams, '  ')).toHaveLength(teams.length)
  })

  it('matches every word, in any order', () => {
    expect(labels('university boston')).toEqual(['Boston University'])
  })

  it('puts label prefixes first, then word starts, then substrings', () => {
    expect(labels('bo')).toEqual(['Boston College', 'Boston University'])
    expect(labels('dom')).toEqual(['Old Dominion'])
    expect(labels('east')).toEqual(['Northeastern'])
  })

  it('ignores punctuation in the query and the label', () => {
    expect(labels('st marys')).toEqual(["St. Mary's"])
    expect(labels('marys')).toEqual(["St. Mary's"])
  })

  it('matches initials, of the label or the slug', () => {
    expect(labels('ucf')).toEqual(['U of Central Florida'])
    expect(labels('bu')).toEqual(['Boston University'])
  })

  it('searches the detail text', () => {
    expect(labels('saisa')).toEqual(['U of Central Florida'])
  })

  it('returns nothing when no item matches', () => {
    expect(labels('zzz')).toEqual([])
  })
})
