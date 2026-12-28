import type { StandingRow } from '../types/api'

const ordinalRules = new Intl.PluralRules('en-US', { type: 'ordinal' })
const suffixes: Record<string, string> = { one: 'st', two: 'nd', few: 'rd', other: 'th' }

/** 1 -> "1st", 12 -> "12th" */
export const ordinal = (n: number) => `${n}${suffixes[ordinalRules.select(n)]}`

/** Season slug "f25" -> "Fall 2025" */
export function seasonName(slug: string): string {
  const term = slug[0] === 'f' ? 'Fall' : 'Spring'
  return `${term} 20${slug.slice(1)}`
}

/** Points without a trailing ".0" */
export const pts = (n: number | null | undefined) => (n == null ? '' : Number.isInteger(n) ? String(n) : n.toFixed(1))

const monthFmt = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })

/**
 * Compact date range: "Oct 3–4", "Oct 31–Nov 1", "Dec 30, 2025–Jan 2, 2026".
 * The year is added when asked, or always when the range crosses a year.
 */
export function dateRange(start: string, end: string, withYear = false): string {
  const s = new Date(`${start}T00:00:00Z`)
  const e = new Date(`${end}T00:00:00Z`)
  const [sm, em] = [monthFmt.format(s), monthFmt.format(e)]
  const [sd, ed] = [s.getUTCDate(), e.getUTCDate()]
  const [sy, ey] = [s.getUTCFullYear(), e.getUTCFullYear()]
  if (sy !== ey) return `${sm} ${sd}, ${sy}–${em} ${ed}, ${ey}`
  const year = withYear ? `, ${ey}` : ''
  if (start === end) return `${sm} ${sd}${year}`
  return sm === em ? `${sm} ${sd}–${ed}${year}` : `${sm} ${sd}–${em} ${ed}${year}`
}

/** [1,2,3,5,6] -> "1–3, 5–6" */
export function raceRanges(races: number[]): string {
  const sorted = [...races].sort((a, b) => a - b)
  const out: string[] = []
  let i = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++
    out.push(i === j ? `${sorted[i]}` : `${sorted[i]}–${sorted[j]}`)
    i = j + 1
  }
  return out.join(', ')
}

/** Chronological sort key for a season slug: s26 (spring) comes before f26 (fall). */
export const seasonOrder = (slug: string) => 2000 + Number(slug.slice(1)) + (slug[0] === 'f' ? 0.5 : 0)

/** The academic year a season belongs to, as its fall year: f25 -> 2025, s26 -> 2025. */
export const academicYear = (slug: string) => 2000 + Number(slug.slice(1)) - (slug[0] === 's' ? 1 : 0)

/** Slug for a season starting on `startDate`: f26 for fall (August–December), s27 for spring. */
export const seasonSlugFor = (startDate: string) => `${Number(startDate.slice(5, 7)) >= 8 ? 'f' : 's'}${startDate.slice(2, 4)}`

/** "2026-12-12" -> "Sat Dec 12" */
export const dayLabel = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).replace(',', '')

/** An entry without what doesn't tell it apart: "Yale", "Yale 2" where a school has several boats, or at a singlehanded regatta "Anna Lee". */
export function shortEntryName(e: Pick<StandingRow, 'team' | 'entryName' | 'sailor'>, all: Pick<StandingRow, 'team'>[]): string {
  if (e.sailor) return e.sailor.name
  if (all.filter((s) => s.team.slug === e.team.slug).length < 2) return e.team.schoolName
  return `${e.team.schoolName} ${e.entryName.match(/\d+$/)?.[0] ?? e.entryName}`
}

/** "2" from "Bruins 2", for a school with several boats entered. A lone entry is just the school. */
export const entryNumber = (entryName: string) => entryName.match(/\s(\d+)$/)?.[1]
