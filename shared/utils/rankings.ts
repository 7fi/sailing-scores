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

/** How many years a team's page goes back in its rankings, which is about how long anyone sails for it. */
const TEAM_YEARS = 4
/** Nobody has been on a team for longer than this. Someone who seems to have been has a stray result of a namesake's. */
export const LONGEST_ON_TEAM = 6

const yearsBefore = (day: string, years: number) => `${Number(day.slice(0, 4)) - years}${day.slice(4)}`

/**
 * The days from which to which a team's page shows its rankings: the last 4 years, or since the one who has been on the
 * team the longest joined it, if that's earlier. A page about a day before then has those of the years up to the end of
 * that day's school year, so that it stays the same for every day picked in it. `joined` gives that first day on the
 * team, of everyone on it in the school year of a day.
 */
export async function teamRankingYears(latest: string, shown: string, joined: (day: string) => Promise<string | null>): Promise<{ from: string; to: string }> {
  const upTo = async (to: string) => {
    const years = yearsBefore(to, TEAM_YEARS)
    const first = await joined(to)
    return { from: first && first < years ? first : years, to }
  }
  const now = await upTo(latest)
  if (shown >= now.from) return now
  const fall = Number(shown.slice(5, 7)) >= 8
  return upTo(`${Number(shown.slice(0, 4)) + Number(fall)}-07-31`)
}

type Likely = { position: number; best: number; worst: number }

/**
 * How to draw everyone's likely range on a list: a line from their best to their worst place, around a dot at the
 * place they have, which is at the same point for all of them. In % of the width, which the list's longest lines
 * fill. More places between the two always makes a longer line, but twice as many only makes it 1.6 times as long:
 * otherwise the short ones, at the top, would be too small to see.
 */
export function likelyLines(list: Likely[]): (r: Likely) => { from: number; dot: number; to: number } {
  const widest = Math.max(1, ...list.map((r) => r.worst - r.best))
  const sides = (r: Likely) => {
    const places = r.worst - r.best
    if (!places) return { up: 0, down: 0 }
    const length = (places / widest) ** 0.7
    const up = (length * (Math.min(Math.max(r.position, r.best), r.worst) - r.best)) / places
    return { up, down: length - up }
  }
  const all = list.map(sides)
  const up = Math.max(0, ...all.map((s) => s.up))
  const width = up + Math.max(0, ...all.map((s) => s.down))
  /** Rounded, since the server and the browser can differ in the last digit of a power. */
  const at = (x: number) => (width ? Math.round((x / width) * 1000) / 10 : 50)
  return (r) => {
    const s = sides(r)
    return { from: at(up - s.up), dot: at(up), to: at(up + s.down) }
  }
}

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
