import { query } from '../../utils/db'
import type { Rank, Ranked, RankingPage, RankingRecord, SailorRankings, TeamRankings, TeamRef } from '../../../shared/types/api'
import { isSailorList, isTeamList, isWomensList, type RankingList, type SailorList, type TeamList } from '../../../shared/utils/rankings'
import { parseTeamRef, teamRefJson } from './teamRef'

/*
 * The rankings, which only `npm run rankings` writes (ratings/, 020_rankings.sql). Every run is kept, so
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

/** A team on every list it has been on, and its sailors, as of `day` or now. */
export async function teamRankings(teamId: number, day?: string): Promise<TeamRankings> {
  const all = await runs()
  const at = runOn(all, day)
  const run = all[at]?.id ?? 0
  const [history, sizes, sailors, pairs] = await Promise.all([
    query<Ranked & { run_id: number; list: string }>(
      `SELECT r.run_id, r.list, ${ranking()} FROM team_rankings r JOIN ranking_runs n ON n.id = r.run_id
        WHERE r.team_id = ? ORDER BY r.list, n.day`,
      [teamId],
    ),
    query<{ list: string; size: number }>('SELECT list, COUNT(*) AS size FROM team_rankings WHERE run_id = ? GROUP BY list', [run]),
    query<{ role: 'skipper' | 'crew'; slug: string; name: string; position: number | null; women_position: number | null; rating: number; races: number }>(
      `SELECT r.role, s.slug, ${sailorName('s')} AS name, r.position, r.women_position, r.rating, r.races
         FROM sailor_rankings r JOIN sailors s ON s.id = r.sailor_id
        WHERE r.run_id = ? AND r.team_id = ?
        ORDER BY r.position IS NULL, r.position, r.races DESC, r.rating DESC`,
      [run, teamId],
    ),
    query<{
      skipper_slug: string
      skipper: string
      crew_slug: string
      crew: string
      position: number
      women_position: number | null
      rating: number
      races: number
    }>(
      `SELECT k.slug AS skipper_slug, ${sailorName('k')} AS skipper, w.slug AS crew_slug, ${sailorName('w')} AS crew,
              r.position, r.women_position, r.rating, r.races
         FROM pair_rankings r JOIN sailors k ON k.id = r.skipper_id JOIN sailors w ON w.id = r.crew_id
        WHERE r.run_id = ? AND r.team_id = ?
        ORDER BY r.position`,
      [run, teamId],
    ),
  ])
  const sailorsAs = (role: 'skipper' | 'crew') =>
    sailors
      .filter((s) => s.role === role)
      .map((s) => ({ sailor: { slug: s.slug, name: s.name }, position: s.position, womensPosition: s.women_position, rating: s.rating, races: s.races }))
  return {
    day: all[at]?.day ?? null,
    days: all.map((r) => r.day),
    records: records(
      all,
      at,
      history.map((h) => ({ ...h, list: teamListOf(h.list) })),
      new Map(sizes.map((s) => [teamListOf(s.list), s.size])),
    ),
    skippers: sailorsAs('skipper'),
    crews: sailorsAs('crew'),
    pairs: pairs.map((p) => ({
      skipper: { slug: p.skipper_slug, name: p.skipper },
      crew: { slug: p.crew_slug, name: p.crew },
      position: p.position,
      womensPosition: p.women_position,
      rating: p.rating,
      races: p.races,
    })),
  }
}

/** A sailor as skipper and as crew, and the pairs they're half of. Undefined when the slug isn't a sailor. */
export async function sailorRankings(slug: string): Promise<SailorRankings | undefined> {
  const [sailor] = await query<{ id: number }>('SELECT id FROM sailors WHERE slug = ?', [slug])
  if (!sailor) return undefined
  const all = await runs()
  const latest = all.at(-1)?.id ?? 0
  const historyOn = (women: boolean) =>
    query<Ranked & { run_id: number; role: 'skipper' | 'crew' }>(
      `SELECT r.run_id, r.role, ${ranking(women)} FROM sailor_rankings r JOIN ranking_runs n ON n.id = r.run_id
        WHERE r.sailor_id = ? AND r.${women ? 'women_position' : 'position'} IS NOT NULL ORDER BY r.role, n.day`,
      [sailor.id],
    )
  const [history, womensHistory, sizes, ratings, pairs] = await Promise.all([
    historyOn(false),
    historyOn(true),
    query<{ role: 'skipper' | 'crew'; size: number; women: number }>(
      'SELECT role, COUNT(position) AS size, COUNT(women_position) AS women FROM sailor_rankings WHERE run_id = ? GROUP BY role',
      [latest],
    ),
    query<{
      role: 'skipper' | 'crew'
      position: number | null
      rating: number
      margin: number
      races: number
      team: TeamRef | string
      own_part: number
      team_part: number
      skippers_part: number | null
    }>(
      `SELECT r.role, r.position, r.rating, r.margin, r.races, ${teamRefJson('t')} AS team, r.own_part, r.team_part, r.skippers_part
         FROM sailor_rankings r JOIN teams t ON t.id = r.team_id
        WHERE r.run_id = ? AND r.sailor_id = ? ORDER BY r.races DESC, r.role`,
      [latest, sailor.id],
    ),
    query<{ role: 'skipper' | 'crew'; slug: string; name: string; position: number; races: number }>(
      `SELECT IF(r.skipper_id = ?, 'skipper', 'crew') AS role, s.slug, ${sailorName('s')} AS name, r.position, r.races
         FROM pair_rankings r JOIN sailors s ON s.id = IF(r.skipper_id = ?, r.crew_id, r.skipper_id)
        WHERE r.run_id = ? AND (r.skipper_id = ? OR r.crew_id = ?)
        ORDER BY r.position`,
      [sailor.id, sailor.id, latest, sailor.id, sailor.id],
    ),
  ])
  return {
    days: all.map((r) => r.day),
    records: records(
      all,
      all.length - 1,
      [...history.map((h) => ({ ...h, list: sailorListOf(h.role) })), ...womensHistory.map((h) => ({ ...h, list: sailorListOf(h.role, true) }))],
      new Map(sizes.flatMap((s) => [[sailorListOf(s.role), s.size], [sailorListOf(s.role, true), s.women]] as const)),
    ),
    ratings: ratings.map((r) => ({
      list: r.role === 'skipper' ? 'skippers' : 'crews',
      position: r.position,
      rating: r.rating,
      margin: r.margin,
      races: r.races,
      team: parseTeamRef(r.team)!,
      parts: { own: r.own_part, team: r.team_part, skippers: r.skippers_part },
    })),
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
