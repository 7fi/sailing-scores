import { ordinal, seasonName, seasonSlugFor } from './format'

/** The rankings, by their name in URLs (/api/rankings/open-team-racing). */
export const TEAM_LISTS = ['open', 'women', 'open-team-racing', 'women-team-racing'] as const
export const SAILOR_LISTS = ['skippers', 'crews', 'singlehanded'] as const
export const RANKING_LISTS = [...TEAM_LISTS, ...SAILOR_LISTS, 'pairs'] as const

export type TeamList = (typeof TEAM_LISTS)[number]
export type SailorList = (typeof SAILOR_LISTS)[number]
export type RankingList = (typeof RANKING_LISTS)[number]

const isIn = <T extends string>(lists: readonly T[], value: string): value is T => (lists as readonly string[]).includes(value)
export const isRankingList = (value: string): value is RankingList => isIn(RANKING_LISTS, value)
export const isTeamList = (list: RankingList): list is TeamList => isIn(TEAM_LISTS, list)

/** A regatta's strength also says how many of this many best skippers were there. */
export const STRENGTH_TOP = 50

/** Races in the last 12 months that it takes to be ranked, as in ratings/settings.py. */
export const racesToBeRanked = (list: RankingList) => (list === 'singlehanded' ? 10 : 15)

/** A sailor's place in the boat, as in `?role=crew`. */
export const roleOf = (list: SailorList) => (list === 'singlehanded' ? list : (list.slice(0, -1) as 'skipper' | 'crew'))
export const sailorListOf = (role: 'skipper' | 'crew' | 'singlehanded'): SailorList => (role === 'singlehanded' ? role : `${role}s`)

/** What someone on the list is called, for "1st open" or "12th skipper". */
const NAMES: Record<RankingList, string> = {
  open: 'open',
  women: "women's",
  'open-team-racing': 'open team racing',
  'women-team-racing': "women's team racing",
  skippers: 'skipper',
  crews: 'crew',
  singlehanded: 'singlehanded',
  pairs: 'pair',
}

/** "Open", "Women's team racing" or "Skipper", for a heading. */
export const listHeading = (list: RankingList) => NAMES[list][0]!.toUpperCase() + NAMES[list].slice(1)

/** "1st open, 3rd women's" or "12th skipper", for a line of text about a team or sailor. */
export const ranksText = (ranks: { list: RankingList; position: number }[]) =>
  ranks.map((r) => `${ordinal(r.position)} ${NAMES[r.list]}`).join(', ')

/** "3–28", or "1" when it's sure. */
export const likelyText = (r: { best: number; worst: number }) => (r.best === r.worst ? `${r.best}` : `${r.best}–${r.worst}`)

/** The same in words: "3rd to 28th", or "1st". */
export const likelyWords = (r: { best: number; worst: number }) => (r.best === r.worst ? ordinal(r.best) : `${ordinal(r.best)} to ${ordinal(r.worst)}`)

/** "+36", "−12" or "0". */
export function signed(points: number): string {
  const whole = Math.round(points)
  return whole > 0 ? `+${whole}` : whole < 0 ? `−${-whole}` : '0'
}

/** Crews are rated in points above or below the average ranked crew, so theirs carry a sign. */
export const ratingText = (rating: number, list: RankingList) => (list === 'crews' ? signed(rating) : `${Math.round(rating)}`)

/** The page a list is on: /rankings, /rankings?racing=team&women=1 or /rankings/skippers. */
export function rankingPath(list: RankingList): string {
  if (!isTeamList(list)) return `/rankings/${list}`
  const query = [list.endsWith('team-racing') && 'racing=team', list.startsWith('women') && 'women=1'].filter(Boolean).join('&')
  return query ? `/rankings?${query}` : '/rankings'
}

/** Places a chart of positions can have a mark at. It's drawn so that 100th to 50th is as big a step as 10th to 5th. */
const MARKS = [1, 2, 3, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]

/** Marks for a chart that has room for everything from `best` to `worst`, first and last included. */
export function positionMarks(best: number, worst: number, most = 5): number[] {
  const first = MARKS.findLastIndex((m) => m <= best)
  let last = MARKS.findIndex((m) => m >= worst)
  if (last < 0) last = MARKS.length - 1
  const marks = MARKS.slice(first, Math.max(last, first + 1) + 1)
  const every = Math.ceil((marks.length - 1) / (most - 1))
  return marks.filter((_, i) => i === marks.length - 1 || (i % every === 0 && marks.length - 1 - i >= every))
}

/** Round marks for a chart of ratings that has room for everything from `low` to `high`, first and last included. */
export function ratingMarks(low: number, high: number, most = 5): number[] {
  const every = [10, 20, 50, 100, 200, 500].find((n) => Math.ceil(high / n) - Math.floor(low / n) < most) ?? 1000
  const first = Math.floor(low / every)
  return Array.from({ length: Math.max(1, Math.ceil(high / every) - first) + 1 }, (_, i) => (first + i) * every)
}

/** Days in order, split into the seasons they were in, to group them in a menu or mark them on a chart. */
export function bySeason(days: string[]): { season: string; name: string; days: string[] }[] {
  const out: { season: string; name: string; days: string[] }[] = []
  for (const day of days) {
    const season = seasonSlugFor(day)
    if (out.at(-1)?.season !== season) out.push({ season, name: seasonName(season), days: [] })
    out.at(-1)!.days.push(day)
  }
  return out
}
