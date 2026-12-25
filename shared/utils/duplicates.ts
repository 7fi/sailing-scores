/**
 * Finding sailor records that are probably one person. Techscore publishes nothing that ties its
 * profiles together, so this goes by name, class year and school, and rules out pairs that were at
 * two regattas at once. An admin decides (/admin/sailors).
 */
import type { DuplicateKind } from '../types/api'
import { normalizeForMatch } from './match'

export interface Candidate {
  id: number
  slug: string
  name: string
  gradYear: number | null
  gender: string | null
  claimed: boolean
  /** Every regatta they raced, with the team they raced for. Dates are YYYY-MM-DD. */
  raced: { regattaId: number; teamId: number; start: string; end: string }[]
  /** Their current team, for those who haven't raced. */
  teamId: number | null
}

/** "Mary-Kate O'Hara" and "Mary Kate OHara" are one key. */
export const nameKey = (name: string) => normalizeForMatch(name).replaceAll(' ', '')

/** Two regattas that overlap, or one regatta sailed for two teams: nobody can have done both. */
export function atOnce(a: Candidate, b: Candidate) {
  for (const x of a.raced) {
    for (const y of b.raced) {
      if (x.regattaId === y.regattaId ? x.teamId !== y.teamId : x.start <= y.end && y.start <= x.end) return [x, y] as const
    }
  }
  return null
}

const teamsOf = (c: Candidate) => new Set(c.raced.length ? c.raced.map((r) => r.teamId) : c.teamId ? [c.teamId] : [])
const shareTeam = (a: Candidate, b: Candidate) => {
  const teams = teamsOf(a)
  return [...teamsOf(b)].some((t) => teams.has(t))
}

/** Longer than anyone sails in college, with gap and graduate years. Catches namesakes when a class year is missing. */
const MAX_CAREER_YEARS = 8
function careerYears(a: Candidate, b: Candidate) {
  const years = [...a.raced, ...b.raced].map((r) => Number(r.start.slice(0, 4)))
  return years.length ? Math.max(...years) - Math.min(...years) : 0
}

/** Same person, going by everything but the name? */
function plausible(a: Candidate, b: Candidate): boolean {
  if (a.claimed && b.claimed) return false
  if (a.gender && b.gender && a.gender !== b.gender) return false
  // At one school, a class year moves with a gap year or a graduate year. Across schools, namesakes are
  // too common for more than one year apart.
  if (a.gradYear && b.gradYear && Math.abs(a.gradYear - b.gradYear) > (shareTeam(a, b) ? 4 : 1)) return false
  return careerYears(a, b) <= MAX_CAREER_YEARS && !atOnce(a, b)
}

function kindOf(group: Candidate[]): DuplicateKind {
  const [first, ...rest] = group
  if (rest.some((c) => !c.gradYear || c.gradYear !== first!.gradYear)) return 'year'
  return rest.every((c) => shareTeam(first!, c)) ? 'school' : 'transfer'
}

/** Techscore gives the first profile the plain name and later ones a suffix, so the shortest address is the one to keep. */
const keepFirst = (a: Candidate, b: Candidate) => a.slug.length - b.slug.length || b.raced.length - a.raced.length || a.id - b.id

const lastRaced = (g: Candidate[]) => g.flatMap((c) => c.raced).reduce((d, r) => (r.end > d ? r.end : d), '')

/** Groups of records that look like one person, the most recently active first. `distinct` holds "id:id" pairs, lower id first. */
export function findDuplicates<T extends Candidate>(candidates: T[], distinct: ReadonlySet<string> = new Set()): { kind: DuplicateKind; records: T[] }[] {
  const byName = new Map<string, T[]>()
  for (const c of candidates) {
    const key = nameKey(c.name)
    if (!key) continue
    const same = byName.get(key)
    if (same) same.push(c)
    else byName.set(key, [c])
  }
  const isDistinct = (a: T, b: T) => distinct.has(`${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`)
  const groups: T[][] = []
  for (const same of byName.values()) {
    // Surest pairs first, so a namesake a year apart doesn't take the place of someone's own second profile.
    const pairs = same
      .flatMap((a, i) => same.slice(i + 1).map((b) => ({ a, b })))
      .filter(({ a, b }) => !isDistinct(a, b) && plausible(a, b))
      .map((p) => ({ ...p, rank: ['school', 'transfer', 'year'].indexOf(kindOf([p.a, p.b])) }))
      .sort((x, y) => x.rank - y.rank)
    const groupOf = new Map<T, T[]>(same.map((c) => [c, [c]]))
    for (const { a, b } of pairs) {
      const [x, y] = [groupOf.get(a)!, groupOf.get(b)!]
      if (x === y || !x.every((c) => y.every((d) => !isDistinct(c, d) && plausible(c, d)))) continue
      x.push(...y)
      for (const c of y) groupOf.set(c, x)
    }
    groups.push(...new Set([...groupOf.values()].filter((g) => g.length > 1)))
  }
  return groups
    .map((g) => ({ kind: kindOf(g), records: g.sort(keepFirst), last: lastRaced(g) }))
    .sort((a, b) => b.last.localeCompare(a.last) || a.records[0]!.name.localeCompare(b.records[0]!.name))
    .map(({ kind, records }) => ({ kind, records }))
}
