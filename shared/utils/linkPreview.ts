import { stateText, yearLabel } from '../championships/text'
import type { ChampionshipYear, Comparison, PublicProfile, RankingPage, RegattaSummary, SailorResult, SailorStats, StandingRow, TeamRef } from '../types/api'
import { dateRange, ordinal, pts, shortEntryName } from './format'
import { ranksText, type RankingList } from './rankings'

/**
 * What a link to a page looks like in a message or a post. Some apps, iMessage among them, show only the
 * title and the picture, so a title says what someone would open the link for.
 */
export interface LinkPreview {
  title: string
  description: string
  /** Whose burgee is the picture. Without one it's the site's own. */
  team?: TeamRef | null
}

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`
const sentence = (parts: (string | 0 | null | undefined | false)[]) => parts.filter(Boolean).join(' · ')
/** "1. Yale, 2. Brown, 3. Tufts", with a tie as "T1. Yale, T1. Brown". */
const list = (rows: { position: number; name: string }[]) =>
  rows.map((r) => `${rows.filter((x) => x.position === r.position).length > 1 ? 'T' : ''}${r.position}. ${r.name}`).join(', ')

/** Any of a regatta's pages: `page` is which ("Rotation"), and `standings` come with those that have them. */
export function regattaPreview(r: RegattaSummary, page?: string, standings: StandingRow[] = []): LinkPreview {
  const top = standings
    .filter((s): s is StandingRow & { position: number } => s.position != null)
    .sort((a, b) => a.position - b.position)
    .slice(0, 3)
  const names = top.map((s) => ({ position: s.position, name: shortEntryName(s, standings) }))
  const about = sentence([
    dateRange(r.startDate, r.endDate, true),
    r.venue?.name,
    r.entryCount > 0 && count(r.entryCount, r.singlehanded ? 'sailor' : 'team'),
    r.boatClass,
  ])
  const score = (s: StandingRow) => (s.points == null ? '' : ` ${pts(s.points)}`)
  const places = list(top.map((s, i) => ({ position: s.position, name: names[i]!.name + score(s) })))
  const races = r.racesCounted ? ` after ${count(r.racesCounted, 'race')}` : ''
  return {
    // A message keeps the preview it was sent with, so only a finished regatta's places are in the title.
    title: page ? `${page}: ${r.name}` : r.status === 'final' && names.length ? `${r.name}: ${list(names)}` : r.name,
    description: !places ? about : r.status === 'final' ? `${places}. ${about}` : `${places}${races}. ${about}`,
    team: r.leader ?? r.hosts[0],
  }
}

const placeText = (r: SailorResult) => `${ordinal(r.overallPosition!)} of ${r.regatta.entryCount} at ${r.regatta.name}`

export function sailorPreview(p: PublicProfile): LinkPreview {
  const latest = p.results.find((r) => r.overallPosition != null)
  const regattas = new Set(p.results.map((r) => `${r.regatta.season}/${r.regatta.slug}`)).size
  return {
    title: p.team ? `${p.name}, ${p.team.schoolName}` : p.name,
    description: sentence([
      p.ranks.length ? `Ranked ${ranksText(p.ranks)}` : null,
      p.gradYear && `Class of ${p.gradYear}`,
      regattas > 0 && count(regattas, 'regatta'),
      latest && `Latest: ${placeText(latest)}`,
    ]),
    team: p.team,
  }
}

/** A link can be to some of their races only, such as those in heavy wind. */
export function statsPreview({ sailor, kind, total, filters }: SailorStats): LinkPreview {
  const race = kind === 'team' ? 'team race' : 'race'
  const races = total && (Object.keys(filters).length ? `${total.races} of their ${race}s` : count(total.races, race))
  const share = total && `${Math.round(total.share * 100)}%`
  return {
    title: `${sailor.name}: stats`,
    description: total
      ? `${kind === 'team' ? `Won ${share}` : `Beat ${share} of the boats`} in ${races} at ${count(total.regattas, 'regatta')}`
      : 'No races with results yet.',
    team: sailor.team,
  }
}

export function comparisonPreview({ a, b, records }: Comparison): LinkPreview {
  const kinds = { fleet: 'fleet races', singlehanded: 'singlehanded races', team: 'team races' }
  return {
    title: `${a.sailor.name} and ${b.sailor.name}`,
    description: records.length ? `Against each other: ${records.map((r) => `${r.a}–${r.b} in ${kinds[r.kind]}`).join(', ')}` : "They've never raced each other.",
    team: a.sailor.team,
  }
}

export const teamPreview = (
  team: TeamRef,
  about: { season: string; ranks: { list: RankingList; position: number }[]; regattas?: number; best?: number | null },
  page?: string,
): LinkPreview => ({
  title: `${team.schoolName} sailing${page ? ` ${page}` : ''}`,
  description: sentence([
    about.ranks.length ? `Ranked ${ranksText(about.ranks)}` : null,
    about.season,
    about.regattas ? count(about.regattas, 'regatta') : null,
    about.best && `best finish ${ordinal(about.best)}`,
  ]),
  team,
})

/** `title` is the ranking's name: "Skipper rankings". */
export function rankingPreview(title: string, page: RankingPage, conference: string): LinkPreview {
  const rows = page.rows.filter((r) => !conference || r.conference === conference).slice(0, 5)
  const places = rows.map((r) => ({
    position: conference ? r.conferencePosition : r.position,
    name: r.sailors.length ? `${r.sailors.map((s) => s.name).join(' and ')} (${r.team.schoolName})` : r.team.schoolName,
  }))
  return {
    title: `${conference || 'College sailing'} ${title[0]!.toLowerCase()}${title.slice(1)}`,
    description: page.day && places.length ? `${dateRange(page.day, page.day, true)}: ${list(places)}` : 'There are no rankings yet.',
    team: rows[0]?.team,
  }
}

/** The winners so far, then where the others stand. */
export const championshipsPreview = ({ year, championships }: ChampionshipYear): LinkPreview => ({
  title: `National championships ${yearLabel(year)}: who's in and how`,
  description: championships.map((c) => `${c.name}: ${stateText(c)}`).join('. '),
})
