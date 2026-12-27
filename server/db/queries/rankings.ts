import { query } from '../../utils/db'
import type { Rank, Rated, Ranked, RankingPage, RankingRecord, SailorRankings, SailorRole, TeamRankings, TeamRef } from '../../../shared/types/api'
import { isSailorList, isTeamList, isWomensList, type RankingList, type SailorList, type TeamList } from '../../../shared/utils/rankings'
import { seasonSlugFor } from '../../../shared/utils/format'
import { parseTeamRef, teamRefJson } from './teamRef'

/*
 * The rankings, which only `npm run rankings` writes (ratings/, 020_rankings.sql and after). Every run is kept, so
 * the latest one is the ranking now and the others are its history.
 */

interface Run {
  id: number
  day: string
}

/** Every run, oldest first. */
const runs = () => query<Run>('SELECT id, day FROM ranking_runs ORDER BY day')

/** Which run was the latest on `day`, or is now: its place in `all`. A day before the first gives the first. */
const runOn = (all: Run[], day?: string) => (day ? Math.max(0, all.findLastIndex((r) => r.day <= day)) : all.length - 1)

/** The database's names for the lists. */
const TEAM_LIST_NAMES: Record<TeamList, string> = {
  open: 'open',
  women: 'women',
  'open-team-racing': 'open_team_racing',
  'women-team-racing': 'women_team_racing',
}
const teamListOf = (name: string) => name.replaceAll('_', '-') as TeamList
const sailorListOf = (role: 'skipper' | 'crew', women = false) => `${women ? 'women-' : ''}${role}s` as SailorList

/** Sailors and pairs have their place on the women's list in columns of its own. A team has a row for each list. */
const ranking = (women = false) => {
  const w = women ? 'women_' : ''
  return `r.${w}position AS position, r.${w}best_position AS best, r.${w}worst_position AS worst, r.rating, r.margin`
}
const ranked = (r: Ranked): Ranked => ({ position: r.position, best: r.best, worst: r.worst, rating: r.rating, margin: r.margin })
const sailorName = (alias: 's' | 'k' | 'w') => `CONCAT(${alias}.first_name, ' ', ${alias}.last_name)`

/** One list as of `day`, or now. */
export async function rankingPage(list: RankingList, day?: string): Promise<RankingPage> {
  const all = await runs()
  const at = runOn(all, day)
  const [run, before] = [all[at], all[at - 1]]
  const page = { day: run?.day ?? null, previousDay: before?.day ?? null, days: all.map((r) => r.day) }
  if (!run) return { ...page, rows: [] }

  type Row = Ranked & { previous: number | null; back: number; team: TeamRef | string; conference: string | null; races: number | null } & {
    slug?: string
    name?: string
    crew_slug?: string
    crew_name?: string
  }
  const women = isWomensList(list) && !isTeamList(list)
  const position = women ? 'women_position' : 'position'
  const about = `${ranking(women)}, b.${position} AS previous, ${teamRefJson('t')} AS team, c.abbreviation AS conference`
  const joins = 'JOIN teams t ON t.id = r.team_id LEFT JOIN conferences c ON c.id = t.conference_id'
  const beforeId = before?.id ?? 0
  /** Whether someone who wasn't in the rankings before was in earlier ones. */
  const back = (table: string, same: string) =>
    `b.${position} IS NULL AND EXISTS (SELECT 1 FROM ${table} e JOIN ranking_runs n ON n.id = e.run_id
                                       WHERE ${same} AND e.${position} IS NOT NULL AND n.day < ?) AS back`

  let rows: Row[]
  if (isTeamList(list)) {
    rows = await query<Row>(
      `SELECT ${about}, NULL AS races, ${back('team_rankings', 'e.team_id = r.team_id AND e.list = r.list')}
         FROM team_rankings r ${joins}
         LEFT JOIN team_rankings b ON b.run_id = ? AND b.list = r.list AND b.team_id = r.team_id
        WHERE r.run_id = ? AND r.list = ?
        ORDER BY r.position`,
      [run.day, beforeId, run.id, TEAM_LIST_NAMES[list]],
    )
  } else if (!isSailorList(list)) {
    rows = await query<Row>(
      `SELECT ${about}, r.races, k.slug, ${sailorName('k')} AS name, w.slug AS crew_slug, ${sailorName('w')} AS crew_name,
              ${back('pair_rankings', 'e.skipper_id = r.skipper_id AND e.crew_id = r.crew_id')}
         FROM pair_rankings r ${joins}
         JOIN sailors k ON k.id = r.skipper_id
         JOIN sailors w ON w.id = r.crew_id
         LEFT JOIN pair_rankings b ON b.run_id = ? AND b.skipper_id = r.skipper_id AND b.crew_id = r.crew_id
        WHERE r.run_id = ? AND r.${position} IS NOT NULL
        ORDER BY r.${position}`,
      [run.day, beforeId, run.id],
    )
  } else {
    rows = await query<Row>(
      `SELECT ${about}, r.races, s.slug, ${sailorName('s')} AS name,
              ${back('sailor_rankings', 'e.sailor_id = r.sailor_id AND e.role = r.role')}
         FROM sailor_rankings r ${joins}
         JOIN sailors s ON s.id = r.sailor_id
         LEFT JOIN sailor_rankings b ON b.run_id = ? AND b.role = r.role AND b.sailor_id = r.sailor_id
        WHERE r.run_id = ? AND r.role = ? AND r.${position} IS NOT NULL
        ORDER BY r.${position}`,
      [run.day, beforeId, run.id, list.endsWith('skippers') ? 'skipper' : 'crew'],
    )
  }
  const soFar = new Map<string | null, number>()
  const nextIn = (conference: string | null) => soFar.set(conference, (soFar.get(conference) ?? 0) + 1).get(conference)!
  return {
    ...page,
    rows: rows.map((r) => ({
      ...ranked(r),
      conferencePosition: nextIn(r.conference),
      previous: r.previous,
      back: !!r.back,
      team: parseTeamRef(r.team)!,
      conference: r.conference,
      sailors: [
        ...(r.slug ? [{ slug: r.slug, name: r.name! }] : []),
        ...(r.crew_slug ? [{ slug: r.crew_slug, name: r.crew_name! }] : []),
      ],
      races: r.races,
    })),
  }
}

type HistoryRow = Ranked & { run_id: number; list: RankingList }

/** Every ranking a team or sailor has been in, as a record for each list. `at` is which run counts as now. */
function records(all: Run[], at: number, history: HistoryRow[], sizes: Map<RankingList, number>): RankingRecord[] {
  const dayOf = new Map(all.map((r) => [r.id, r.day]))
  const lists = [...new Set(history.map((h) => h.list))]
  return lists.map((list) => {
    const mine = history.filter((h) => h.list === list)
    const now = mine.find((h) => h.run_id === all[at]?.id)
    const previous = mine.find((h) => h.run_id === all[at - 1]?.id)
    return {
      list,
      now: now ? ranked(now) : null,
      previous: previous?.position ?? null,
      back: !previous && dayOf.get(mine[0]!.run_id)! < all[at]!.day,
      of: sizes.get(list) ?? 0,
      history: mine.map((h) => ({ day: dayOf.get(h.run_id)!, ...ranked(h) })),
    }
  })
}

/** The last rankings of a season, or undefined if it's from before there were any. */
export async function lastDayIn(season: string): Promise<string | undefined> {
  return (await runs()).findLast((r) => seasonSlugFor(r.day) === season)?.day
}

/** A team on every list it has been on, and its pairs, as of `day` or now. Null if there are no rankings yet. */
export async function teamRankings(teamId: number, day?: string): Promise<TeamRankings | null> {
  const all = await runs()
  const at = runOn(all, day)
  const run = all[at]
  if (!run) return null
  const [history, sizes, pairs] = await Promise.all([
    query<Ranked & { run_id: number; list: string }>(
      `SELECT r.run_id, r.list, ${ranking()} FROM team_rankings r JOIN ranking_runs n ON n.id = r.run_id
        WHERE r.team_id = ? ORDER BY r.list, n.day`,
      [teamId],
    ),
    query<{ list: string; size: number }>('SELECT list, COUNT(*) AS size FROM team_rankings WHERE run_id = ? GROUP BY list', [run.id]),
    query<{ skipper_slug: string; skipper: string; crew_slug: string; crew: string; position: number; rating: number; races: number }>(
      `SELECT k.slug AS skipper_slug, ${sailorName('k')} AS skipper, w.slug AS crew_slug, ${sailorName('w')} AS crew,
              r.position, r.rating, r.races
         FROM pair_rankings r JOIN sailors k ON k.id = r.skipper_id JOIN sailors w ON w.id = r.crew_id
        WHERE r.run_id = ? AND r.team_id = ?
        ORDER BY r.position`,
      [run.id, teamId],
    ),
  ])
  return {
    day: run.day,
    days: all.map((r) => r.day),
    records: records(
      all,
      at,
      history.map((h) => ({ ...h, list: teamListOf(h.list) })),
      new Map(sizes.map((s) => [teamListOf(s.list), s.size])),
    ),
    pairs: pairs.map((p) => ({
      skipper: { slug: p.skipper_slug, name: p.skipper },
      crew: { slug: p.crew_slug, name: p.crew },
      position: p.position,
      rating: p.rating,
      races: p.races,
    })),
  }
}

export interface RankedSailor {
  role: 'skipper' | 'crew'
  slug: string
  name: string
  grad_year: number | null
  position: number | null
  rating: number
}

/** The team's skippers and crews in the rankings of one day, with or without enough races for a position. */
export const rankedSailors = (teamId: number, day: string) =>
  query<RankedSailor>(
    `SELECT r.role, s.slug, ${sailorName('s')} AS name, s.grad_year, r.position, r.rating
       FROM sailor_rankings r JOIN sailors s ON s.id = r.sailor_id JOIN ranking_runs n ON n.id = r.run_id
      WHERE n.day = ? AND r.team_id = ?`,
    [day, teamId],
  )

/** A sailor as skipper and as crew, and the pairs they're half of. Undefined when the slug isn't a sailor. */
export async function sailorRankings(slug: string): Promise<SailorRankings | undefined> {
  const [sailor] = await query<{ id: number }>('SELECT id FROM sailors WHERE slug = ?', [slug])
  if (!sailor) return undefined
  const all = await runs()
  const latest = all.at(-1)
  if (!latest) return { days: [], roles: [], pairs: [] }

  type Role = 'skipper' | 'crew'
  const [history, sizes, now, changes, pairs] = await Promise.all([
    query<Rated & { day: string; role: Role }>(
      `SELECT n.day, r.role, ${ranking()} FROM sailor_rankings r JOIN ranking_runs n ON n.id = r.run_id
        WHERE r.sailor_id = ? ORDER BY n.day`,
      [sailor.id],
    ),
    query<{ role: Role; size: number; women: number }>(
      'SELECT role, COUNT(position) AS size, COUNT(women_position) AS women FROM sailor_rankings WHERE run_id = ? GROUP BY role',
      [latest.id],
    ),
    query<{ role: Role; women_position: number | null; races: number; team: TeamRef | string; own_part: number; team_part: number; skippers_part: number | null }>(
      `SELECT r.role, r.women_position, r.races, ${teamRefJson('t')} AS team, r.own_part, r.team_part, r.skippers_part
         FROM sailor_rankings r JOIN teams t ON t.id = r.team_id
        WHERE r.run_id = ? AND r.sailor_id = ?`,
      [latest.id, sailor.id],
    ),
    query<{ role: Role; day: string; season: string; slug: string; name: string; points: number }>(
      `SELECT c.role, n.day, s.slug AS season, g.slug, g.name, c.points
         FROM rating_changes c
         JOIN ranking_runs n ON n.id = c.run_id
         JOIN regattas g ON g.id = c.regatta_id
         JOIN seasons s ON s.id = g.season_id
        WHERE c.sailor_id = ? ORDER BY n.day, g.start_date, g.name`,
      [sailor.id],
    ),
    query<{ role: Role; slug: string; name: string; position: number; races: number }>(
      `SELECT IF(r.skipper_id = ?, 'skipper', 'crew') AS role, s.slug, ${sailorName('s')} AS name, r.position, r.races
         FROM pair_rankings r JOIN sailors s ON s.id = IF(r.skipper_id = ?, r.crew_id, r.skipper_id)
        WHERE r.run_id = ? AND (r.skipper_id = ? OR r.crew_id = ?)
        ORDER BY r.position`,
      [sailor.id, sailor.id, latest.id, sailor.id, sailor.id],
    ),
  ])

  const inRole = (role: Role): SailorRole | null => {
    const mine = history.filter((h) => h.role === role).map(({ role: _role, ...h }) => h)
    if (!mine.length) return null
    const rated = mine.find((h) => h.day === latest.day)
    const about = now.find((n) => n.role === role)
    const size = sizes.find((s) => s.role === role)
    const previous = mine.find((h) => h.day === all.at(-2)?.day)?.position ?? null
    return {
      list: role === 'skipper' ? 'skippers' : 'crews',
      now:
        rated && about
          ? { ...rated, races: about.races, team: parseTeamRef(about.team)!, parts: { own: about.own_part, team: about.team_part, skippers: about.skippers_part } }
          : null,
      of: size?.size ?? 0,
      previous,
      back: previous == null && mine.some((h) => h.position != null && h.day < latest.day),
      women: about?.women_position ? { position: about.women_position, of: size!.women } : null,
      history: mine,
      changes: changes
        .filter((c) => c.role === role)
        .map((c) => ({ day: c.day, regatta: { season: c.season, slug: c.slug, name: c.name }, points: c.points })),
    }
  }
  const roles = [inRole('skipper'), inRole('crew')].filter((r) => r != null)
  const most = (r: SailorRole) => (r.now ? 1e6 + r.now.races : r.history.length)
  return {
    days: all.map((r) => r.day),
    roles: roles.sort((a, b) => most(b) - most(a)),
    pairs: pairs.map((p) => ({ partner: { slug: p.slug, name: p.name }, role: p.role, position: p.position, races: p.races })),
  }
}

const LATEST = '(SELECT id FROM ranking_runs ORDER BY day DESC LIMIT 1)'

/** The team's positions now, for the top of its pages. */
export async function teamRanks(teamId: number): Promise<Rank[]> {
  const rows = await query<{ list: string; position: number }>(
    `SELECT list, position FROM team_rankings WHERE run_id = ${LATEST} AND team_id = ? ORDER BY list`,
    [teamId],
  )
  return rows.map((r) => ({ list: teamListOf(r.list), position: r.position }))
}

/** The sailor's positions now, for the top of their profile. */
export async function sailorRanks(sailorId: number): Promise<Rank[]> {
  const rows = await query<{ role: 'skipper' | 'crew'; position: number; women_position: number | null }>(
    `SELECT role, position, women_position FROM sailor_rankings WHERE run_id = ${LATEST} AND sailor_id = ? AND position IS NOT NULL ORDER BY races DESC, role`,
    [sailorId],
  )
  return rows.flatMap((r) => [
    { list: sailorListOf(r.role), position: r.position },
    ...(r.women_position ? [{ list: sailorListOf(r.role, true), position: r.women_position }] : []),
  ])
}
