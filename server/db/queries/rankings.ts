import { query, queryOne } from '../../utils/db'
import type { Rank, Rated, Ranked, RankingGraph, RankingPage, RankingRecord, RatingParts, SailorRankings, SailorRef, SailorRole, TeamRankings, TeamRef } from '../../../shared/types/api'
import { isTeamList, LONGEST_ON_TEAM, roleOf, sailorListOf, teamRankingYears, type RankingList, type TeamList } from '../../../shared/utils/rankings'
import { GRAPH_AROUND, graphDays, placesByDay, type GraphYears } from '../../../shared/utils/rankingGraph'
import { academicYear, seasonSlugFor } from '../../../shared/utils/format'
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

/** The day of the first run. */
export const firstRankings = async () => (await queryOne<{ day: string | null }>('SELECT MIN(day) AS day FROM ranking_runs'))?.day ?? null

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
/** Someone's place in the boat. A singlehanded regatta counts as that and not as skippering. */
type Role = 'skipper' | 'crew' | 'singlehanded'

const RANKING = 'r.position, r.best_position AS best, r.worst_position AS worst, r.rating, r.margin'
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
  const about = `${RANKING}, b.position AS previous, ${teamRefJson('t')} AS team, c.abbreviation AS conference`
  const joins = 'JOIN teams t ON t.id = r.team_id LEFT JOIN conferences c ON c.id = t.conference_id'
  const beforeId = before?.id ?? 0
  /** Whether someone who wasn't in the rankings before was in earlier ones. */
  const back = (table: string, same: string) =>
    `b.position IS NULL AND EXISTS (SELECT 1 FROM ${table} e JOIN ranking_runs n ON n.id = e.run_id
                                     WHERE ${same} AND e.position IS NOT NULL AND n.day < ?) AS back`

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
  } else if (list === 'pairs') {
    rows = await query<Row>(
      `SELECT ${about}, r.races, k.slug, ${sailorName('k')} AS name, w.slug AS crew_slug, ${sailorName('w')} AS crew_name,
              ${back('pair_rankings', 'e.skipper_id = r.skipper_id AND e.crew_id = r.crew_id')}
         FROM pair_rankings r ${joins}
         JOIN sailors k ON k.id = r.skipper_id
         JOIN sailors w ON w.id = r.crew_id
         LEFT JOIN pair_rankings b ON b.run_id = ? AND b.skipper_id = r.skipper_id AND b.crew_id = r.crew_id
        WHERE r.run_id = ?
        ORDER BY r.position`,
      [run.day, beforeId, run.id],
    )
  } else {
    rows = await query<Row>(
      `SELECT ${about}, r.races, s.slug, ${sailorName('s')} AS name,
              ${back('sailor_rankings', 'e.sailor_id = r.sailor_id AND e.role = r.role')}
         FROM sailor_rankings r ${joins}
         JOIN sailors s ON s.id = r.sailor_id
         LEFT JOIN sailor_rankings b ON b.run_id = ? AND b.role = r.role AND b.sailor_id = r.sailor_id
        WHERE r.run_id = ? AND r.role = ? AND r.position IS NOT NULL
        ORDER BY r.position`,
      [run.day, beforeId, run.id, roleOf(list)],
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

/** Where a list's rows are, and which columns say who's in them. */
function rowsOf(list: RankingList): { table: string; ids: ('team_id' | 'sailor_id' | 'skipper_id' | 'crew_id')[]; where: string; params: string[] } {
  if (isTeamList(list)) return { table: 'team_rankings', ids: ['team_id'], where: 'r.list = ?', params: [TEAM_LIST_NAMES[list]] }
  if (list === 'pairs') return { table: 'pair_rankings', ids: ['skipper_id', 'crew_id'], where: 'TRUE', params: [] }
  return { table: 'sailor_rankings', ids: ['sailor_id'], where: 'r.role = ? AND r.position IS NOT NULL', params: [roleOf(list)] }
}

/**
 * A list over the years up to `day`, or now (graphDays): everyone who was in the top `top` at any time or, with
 * `find` (rankingKey), those just above and below that one on the last day. With a conference, places are in it.
 */
export async function rankingGraph(
  list: RankingList,
  { day, years, top, conference, find }: { day?: string; years: GraphYears; top: number; conference?: string; find?: string },
): Promise<RankingGraph> {
  const all = await runs()
  const last = all[runOn(all, day)]?.day
  if (!last) return { days: [], of: 0, from: 1, to: 1, lines: [], found: false }
  const days = graphDays(all.map((r) => r.day), last, years)

  const { table, ids, where, params } = rowsOf(list)
  /** Who had which place on each day. Positions have no ties, so a conference's places are counted from them. */
  const places = `WITH places AS (
      SELECT n.day, r.team_id AS team, ${ids.map((id, i) => `r.${id} AS id${i}`).join(', ')},
             ${conference ? 'ROW_NUMBER() OVER (PARTITION BY r.run_id ORDER BY r.position)' : 'r.position'} AS place
        FROM ranking_runs n JOIN ${table} r ON r.run_id = n.id
             ${conference ? 'JOIN teams t ON t.id = r.team_id JOIN conferences c ON c.id = t.conference_id AND c.abbreviation = ?' : ''}
       WHERE n.day IN (?) AND ${where})`
  const placesParams = [...(conference ? [conference] : []), days, ...params]
  const slugs = find?.split('/') ?? []
  const whose = isTeamList(list) ? 'teams' : 'sailors'
  type Place = { day: string; place: number }
  const [size, found] = await Promise.all([
    queryOne<{ of: number }>(`${places} SELECT COUNT(*) AS \`of\` FROM places WHERE day = ?`, [...placesParams, last]),
    slugs.length === ids.length
      ? query<Place>(`${places} SELECT day, place FROM places WHERE ${ids.map((_, i) => `id${i} = (SELECT id FROM ${whose} WHERE slug = ?)`).join(' AND ')}`, [
          ...placesParams,
          ...slugs,
        ])
      : [],
  ])
  /** Where the one looked for ended up. */
  const at = found.find((f) => f.day === last)?.place

  type Row = Place & { team: number; id0: number; id1?: number }
  const who = ids.map((_, i) => `id${i}`).join(', ')
  const rows = await query<Row>(
    `${places} SELECT p.* FROM places p JOIN (SELECT DISTINCT ${who} FROM places WHERE ${at ? 'day = ? AND place BETWEEN ? AND ?' : 'place <= ?'}) s USING (${who}) ORDER BY p.day`,
    [...placesParams, ...(at ? [last, at - GRAPH_AROUND, at + GRAPH_AROUND] : [top])],
  )

  const groups = [...Map.groupBy(rows, (r) => `${r.id0}/${r.id1 ?? ''}`).values()]
  const sailorIds = isTeamList(list) ? [] : [...new Set(rows.flatMap((r) => [r.id0, ...(r.id1 ? [r.id1] : [])]))]
  const [teams, sailors] = await Promise.all([
    rows.length ? query<{ id: number } & TeamRef>('SELECT id, slug, school_name AS schoolName FROM teams WHERE id IN (?)', [[...new Set(rows.map((r) => r.team))]]) : [],
    sailorIds.length ? query<{ id: number } & SailorRef>(`SELECT id, slug, ${sailorName('s')} AS name FROM sailors s WHERE id IN (?)`, [sailorIds]) : [],
  ])
  const teamById = new Map(teams.map(({ id, ...t }) => [id, t]))
  const sailorById = new Map(sailors.map(({ id, ...s }) => [id, s]))

  const lowest = Math.max(1, ...rows.map((r) => r.place))
  const lastPlace = (g: Row[]) => (g.at(-1)!.day === last ? g.at(-1)!.place : Infinity)
  return {
    days,
    of: size?.of ?? 0,
    // Around someone, there's room for wherever they've been.
    from: at ? Math.max(1, Math.min(at - GRAPH_AROUND, ...found.map((f) => f.place))) : 1,
    to: at ? Math.min(lowest, Math.max(at + GRAPH_AROUND, ...found.map((f) => f.place))) : Math.min(top, lowest),
    lines: groups
      .sort((a, b) => lastPlace(a) - lastPlace(b) || b.at(-1)!.day.localeCompare(a.at(-1)!.day) || a.at(-1)!.place - b.at(-1)!.place)
      .map((g) => ({
        team: teamById.get(g.at(-1)!.team)!,
        sailors: isTeamList(list) ? [] : [g[0]!.id0, g[0]!.id1].flatMap((id) => sailorById.get(id!) ?? []),
        ...placesByDay(days, g),
      })),
    found: at != null,
  }
}

type HistoryRow = Ranked & { run_id: number; list: RankingList }

/**
 * A record for each list a team was on in some years, from its every ranking (`history`, which says who is back on a
 * list after longer than that). `at` is which run counts as now.
 */
function records(all: Run[], at: number, history: HistoryRow[], sizes: Map<RankingList, number>, years: { from: string; to: string }): RankingRecord[] {
  const dayOf = new Map(all.map((r) => [r.id, r.day]))
  const lists = [...new Set(history.map((h) => h.list))]
  return lists.flatMap((list) => {
    const mine = history.filter((h) => h.list === list)
    const shown = mine.map((h) => ({ day: dayOf.get(h.run_id)!, ...ranked(h) })).filter((h) => h.day >= years.from && h.day <= years.to)
    if (!shown.length) return []
    const now = mine.find((h) => h.run_id === all[at]?.id)
    const previous = mine.find((h) => h.run_id === all[at - 1]?.id)
    return {
      list,
      now: now ? ranked(now) : null,
      previous: previous?.position ?? null,
      back: !previous && dayOf.get(mine[0]!.run_id)! < all[at]!.day,
      of: sizes.get(list) ?? 0,
      history: shown,
    }
  })
}

/** The start of the first season on a team, of those on its roster in the school year of `day`. Null without any. */
async function firstSeason(teamId: number, day: string): Promise<string | null> {
  const fall = academicYear(seasonSlugFor(day))
  const row = await queryOne<{ day: string | null }>(
    `SELECT MIN(s.start_date) AS day FROM roster_entries e JOIN seasons s ON s.id = e.season_id
      WHERE e.team_id = ? AND s.start_date >= ? AND e.sailor_id IN (
        SELECT x.sailor_id FROM roster_entries x JOIN seasons n ON n.id = x.season_id WHERE x.team_id = e.team_id AND n.start_date BETWEEN ? AND ?)`,
    [teamId, `${fall - LONGEST_ON_TEAM + 1}-08-01`, `${fall}-08-01`, `${fall + 1}-07-31`],
  )
  return row?.day ?? null
}

/** The last rankings of a season, or undefined if it's from before there were any. */
export async function lastDayIn(season: string): Promise<string | undefined> {
  return (await runs()).findLast((r) => seasonSlugFor(r.day) === season)?.day
}

/** A team on every list it has been on in the last years (teamRankingYears), and its pairs, as of `day` or now. Null if there are no rankings yet. */
export async function teamRankings(teamId: number, day?: string): Promise<TeamRankings | null> {
  const all = await runs()
  const at = runOn(all, day)
  const run = all[at]
  if (!run) return null
  const [years, history, sizes, pairs] = await Promise.all([
    teamRankingYears(all.at(-1)!.day, run.day, (to) => firstSeason(teamId, to)),
    query<Ranked & { run_id: number; list: string }>(
      `SELECT r.run_id, r.list, ${RANKING} FROM team_rankings r JOIN ranking_runs n ON n.id = r.run_id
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
      years,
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
      WHERE n.day = ? AND r.team_id = ? AND r.role <> 'singlehanded'`,
    [day, teamId],
  )

/** A sailor as skipper, as crew and singlehanded, and the pairs they're half of. Undefined when the slug isn't a sailor. */
export async function sailorRankings(slug: string): Promise<SailorRankings | undefined> {
  const [sailor] = await query<{ id: number }>('SELECT id FROM sailors WHERE slug = ?', [slug])
  if (!sailor) return undefined
  const all = await runs()
  const latest = all.at(-1)
  if (!latest) return { days: [], roles: [], pairs: [] }

  const [history, sizes, now, changes, pairs] = await Promise.all([
    query<Rated & { day: string; role: Role }>(
      `SELECT n.day, r.role, ${RANKING} FROM sailor_rankings r JOIN ranking_runs n ON n.id = r.run_id
        WHERE r.sailor_id = ? ORDER BY n.day`,
      [sailor.id],
    ),
    query<{ role: Role; size: number }>('SELECT role, COUNT(position) AS size FROM sailor_rankings WHERE run_id = ? GROUP BY role', [latest.id]),
    query<{ role: Role; races: number; team: TeamRef | string }>(
      `SELECT r.role, r.races, ${teamRefJson('t')} AS team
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
    query<{ role: 'skipper' | 'crew'; slug: string; name: string; position: number; races: number }>(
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
    const previous = mine.find((h) => h.day === all.at(-2)?.day)?.position ?? null
    return {
      list: sailorListOf(role),
      now:
        rated && about
          ? { ...rated, races: about.races, team: parseTeamRef(about.team)! }
          : null,
      of: sizes.find((s) => s.role === role)?.size ?? 0,
      previous,
      back: previous == null && mine.some((h) => h.position != null && h.day < latest.day),
      history: mine,
      changes: changes
        .filter((c) => c.role === role)
        .map((c) => ({ day: c.day, regatta: { season: c.season, slug: c.slug, name: c.name }, points: c.points })),
    }
  }
  const roles = [inRole('skipper'), inRole('crew'), inRole('singlehanded')].filter((r) => r != null)
  const most = (r: SailorRole) => (r.now ? 1e6 + r.now.races : r.history.length)
  return {
    days: all.map((r) => r.day),
    roles: roles.sort((a, b) => most(b) - most(a)),
    pairs: pairs.map((p) => ({ partner: { slug: p.slug, name: p.name }, role: p.role, position: p.position, races: p.races })),
  }
}

const LATEST = '(SELECT id FROM ranking_runs ORDER BY day DESC LIMIT 1)'

/** What a sailor's latest ratings are made of. For site admins only. */
export async function ratingParts(slug: string): Promise<RatingParts[]> {
  const rows = await query<{ role: Role; own: number; team: number; skippers: number | null }>(
    `SELECT r.role, r.own_part AS own, r.team_part AS team, r.skippers_part AS skippers
       FROM sailor_rankings r JOIN sailors s ON s.id = r.sailor_id
      WHERE r.run_id = ${LATEST} AND s.slug = ?`,
    [slug],
  )
  return rows.map(({ role, ...parts }) => ({ list: sailorListOf(role), ...parts }))
}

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
  const rows = await query<{ role: Role; position: number }>(
    `SELECT role, position FROM sailor_rankings WHERE run_id = ${LATEST} AND sailor_id = ? AND position IS NOT NULL ORDER BY races DESC, role`,
    [sailorId],
  )
  return rows.map((r) => ({ list: sailorListOf(r.role), position: r.position }))
}
