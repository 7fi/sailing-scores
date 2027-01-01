import type { RankingLine, SailorRef, TeamRef } from '../types/api'
import { seasonSlugFor } from './format'
import { isTeamList, type RankingList } from './rankings'

/** How many years a graph of the rankings goes back, as in `?years=4`. */
export type GraphYears = '1' | '4' | 'all'

/** The years asked for, or 1. Nobody sails for college much longer than 4, so only teams have a graph of all of them. */
export const graphYears = (list: RankingList, asked: unknown): GraphYears =>
  asked === '4' || asked === 'all' ? (isTeamList(list) ? asked : '4') : '1'

/**
 * Which rankings a graph up to `last` has, out of all `days`: every one in a year, but in 4 years the last of each
 * month, and in all of them the last of each season. That's about 35 whichever it is, which is as many as it can
 * have before the lines run into each other.
 */
export function graphDays(days: string[], last: string, years: GraphYears): string[] {
  const from = years === 'all' ? '' : `${Number(last.slice(0, 4)) - Number(years)}${last.slice(4)}`
  const part = (day: string) => (years === '1' ? day : years === '4' ? day.slice(0, 7) : seasonSlugFor(day))
  return days.filter((d) => d >= from && d <= last).filter((d, i, all) => !all[i + 1] || part(all[i + 1]!) !== part(d))
}

/** The graph starts with this many from the top and gets this many more at a time, up to GRAPH_MOST. */
export const GRAPH_TOP = 50
export const GRAPH_MOST = 200
/** Around someone who was looked for, it has this many above them and as many below. */
export const GRAPH_AROUND = 10

/** What tells apart who's on a list, as in `?find=`: a team's slug, a sailor's, or a pair's with a slash between. */
export const rankingKey = (r: { team: TeamRef; sailors: SailorRef[] }) => r.sailors.map((s) => s.slug).join('/') || r.team.slug

/** Where one line was on each of the graph's days, from its first to its last, with null where it wasn't ranked. */
export function placesByDay(days: string[], rows: { day: string; place: number }[]): Pick<RankingLine, 'start' | 'places'> {
  const at = new Map(rows.map((r) => [r.day, r.place]))
  const start = days.findIndex((d) => at.has(d))
  const end = days.findLastIndex((d) => at.has(d))
  return { start, places: days.slice(start, end + 1).map((d) => at.get(d) ?? null) }
}

/** Where a line is on day `i`. */
export const placeOn = (line: Pick<RankingLine, 'start' | 'places'>, i: number): number | null => line.places[i - line.start] ?? null

/** Days in a row with a place, so that a line breaks where it wasn't ranked. */
export function stretches(line: Pick<RankingLine, 'start' | 'places'>): { i: number; place: number }[][] {
  const out: { i: number; place: number }[][] = []
  line.places.forEach((place, k) => {
    if (place == null) return
    if (k && line.places[k - 1] != null) out.at(-1)!.push({ i: line.start + k, place })
    else out.push([{ i: line.start + k, place }])
  })
  return out
}
