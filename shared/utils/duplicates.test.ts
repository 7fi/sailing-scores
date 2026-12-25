import { describe, expect, it } from 'vitest'
import { atOnce, findDuplicates, nameKey, type Candidate } from './duplicates'

let nextId = 1
const day = (d: string) => ({ start: d, end: d })
const sailor = (slug: string, gradYear: number | null, raced: [regatta: number, team: number, date: string][] = [], more: Partial<Candidate> = {}): Candidate => ({
  id: nextId++,
  slug,
  name: 'Carter Anderson',
  gradYear,
  gender: 'M',
  claimed: false,
  teamId: null,
  raced: raced.map(([regattaId, teamId, date]) => ({ regattaId, teamId, ...day(date) })),
  ...more,
})
const slugs = (groups: ReturnType<typeof findDuplicates>) => groups.map((g) => [g.kind, ...g.records.map((r) => r.slug)])

describe('findDuplicates', () => {
  it('pairs a transfer, keeping the address without a suffix', () => {
    const now = sailor('carter-anderson-2027', 2027, [[2, 20, '2024-09-14']])
    const before = sailor('carter-anderson', 2027, [[1, 10, '2023-10-07']])
    expect(slugs(findDuplicates([now, before]))).toEqual([['transfer', 'carter-anderson', 'carter-anderson-2027']])
  })
  it('pairs two profiles at one school, even in one regatta', () => {
    const a = sailor('a', 2029, [[1, 10, '2025-09-20']])
    const b = sailor('a-2029', 2029, [[1, 10, '2025-09-20']])
    expect(slugs(findDuplicates([a, b]))).toEqual([['school', 'a', 'a-2029']])
  })
  it('allows class years further apart at one school than across schools', () => {
    const at = (team: number, slug: string, year: number | null, date: string) => sailor(slug, year, [[team * 100 + date.length, team, date]])
    expect(slugs(findDuplicates([at(1, 'a', 2025, '2024-09-01'), at(1, 'a-2', 2027, '2025-09-01')]))).toEqual([['year', 'a', 'a-2']])
    expect(slugs(findDuplicates([at(1, 'a', 2025, '2024-09-01'), at(2, 'a-2', 2026, '2025-09-01')]))).toEqual([['year', 'a', 'a-2']])
    expect(findDuplicates([at(1, 'a', 2025, '2024-09-01'), at(2, 'a-2', 2027, '2025-09-01')])).toEqual([])
    expect(findDuplicates([at(1, 'a', 2015, '2014-09-01'), at(1, 'a-2', 2027, '2025-09-01')])).toEqual([])
  })
  it('leaves out people who were in two places at once', () => {
    const a = sailor('a', 2027, [[1, 10, '2025-09-20']])
    expect(findDuplicates([a, sailor('b', 2027, [[2, 10, '2025-09-20']])])).toEqual([])
    expect(findDuplicates([a, sailor('b', 2027, [[1, 20, '2025-09-20']])])).toEqual([])
  })
  it('leaves out namesakes from different eras when a class year is missing', () => {
    const now = sailor('a', 2027, [[1, 10, '2026-09-20']])
    expect(findDuplicates([now, sailor('a-2', null, [[2, 10, '2011-09-20']])])).toEqual([])
    expect(findDuplicates([now, sailor('a-2', null, [[2, 10, '2024-09-20']])])).toHaveLength(1)
  })
  it('leaves out pairs of two accounts, two genders, or marked as different people', () => {
    const [a, b] = [sailor('a', 2027), sailor('b', 2027)]
    expect(findDuplicates([a, b])).toHaveLength(1)
    expect(findDuplicates([a, b], new Set([`${a.id}:${b.id}`]))).toEqual([])
    expect(findDuplicates([{ ...a, claimed: true }, { ...b, claimed: true }])).toEqual([])
    expect(findDuplicates([a, { ...b, gender: 'F' }])).toEqual([])
    expect(findDuplicates([a, { ...b, gender: null }])).toHaveLength(1)
  })
  it('groups three profiles, but never two people through a third', () => {
    const one = sailor('a', 2027, [[1, 10, '2024-09-01']])
    const two = sailor('a-2027', 2027, [[2, 20, '2025-09-01']])
    const three = sailor('a-2', 2027, [[3, 30, '2026-03-01']])
    expect(slugs(findDuplicates([one, two, three]))).toEqual([['transfer', 'a', 'a-2', 'a-2027']])
    const elsewhere = sailor('a-2', 2027, [[4, 30, '2025-09-01']])
    expect(findDuplicates([one, two, elsewhere])[0]!.records).toHaveLength(2)
  })
  it('puts the same school before a transfer when a record could go either way', () => {
    const a = sailor('a', 2027, [[1, 10, '2024-09-01']])
    const other = sailor('a-2', 2027, [[2, 20, '2025-09-01']])
    const same = sailor('a-2027', 2027, [[3, 10, '2025-09-01']])
    expect(slugs(findDuplicates([a, other, same]))).toEqual([['school', 'a', 'a-2027']])
  })
})

it('nameKey ignores case, accents and punctuation', () => {
  expect(nameKey("Mary-Kate O'Hára")).toBe(nameKey('mary kate Ohara'))
})

it('atOnce finds the regattas that overlap', () => {
  const a = sailor('a', 2027, [[1, 10, '2025-09-13'], [2, 10, '2025-09-20']])
  const b = sailor('b', 2027, [[3, 10, '2025-09-20']])
  expect(atOnce(a, b)?.map((r) => r.regattaId)).toEqual([2, 3])
  expect(atOnce(a, { ...b, raced: [] })).toBeNull()
})
