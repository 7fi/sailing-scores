import type { Division } from '../../../shared/scoring'
import { query, queryOne } from '../../utils/db'
import type { SeasonRow } from '../types'
import type { EntrySailor, TeamListItem, TeamRegatta, TeamRoster, TeamSailor } from '../../../shared/types/api'
import { rankedSailors } from './rankings'
import { divisionPlacements, summariesByIds } from './regattas'
import { entrySailorJson, parseEntrySailor } from './teamRef'

/**
 * Every team, with whether it sailed in either of the two latest seasons that have had a
 * regatta. A season with nothing sailed yet (e.g. spring in January) doesn't count.
 */
export async function listTeams(): Promise<TeamListItem[]> {
  const rows = await query<
    {
      slug: string
      school_name: string
      nickname: string
      city: string | null
      state: string | null
      conf_slug: string | null
      conf_abbr: string | null
      conf_name: string | null
      recent: number
    }
  >(
    `WITH sailed AS (
       SELECT season_id, MAX(start_date) AS last FROM regattas WHERE start_date <= CURRENT_DATE() AND status <> 'scheduled' GROUP BY season_id
     ),
     recent_seasons AS (SELECT season_id FROM sailed ORDER BY last DESC LIMIT 2),
     recent_teams AS (
       SELECT DISTINCT e.team_id
         FROM entries e JOIN regattas r ON r.id = e.regatta_id
        WHERE r.season_id IN (SELECT season_id FROM recent_seasons) AND r.start_date <= CURRENT_DATE()
     )
     SELECT t.slug, t.school_name, t.nickname, t.city, t.state,
            c.slug AS conf_slug, c.abbreviation AS conf_abbr, c.name AS conf_name,
            rt.team_id IS NOT NULL AS recent
       FROM teams t
       LEFT JOIN conferences c ON c.id = t.conference_id
       LEFT JOIN recent_teams rt ON rt.team_id = t.id
      ORDER BY c.abbreviation IS NULL, c.abbreviation, t.school_name`,
  )
  return rows.map((r) => ({
    slug: r.slug,
    schoolName: r.school_name,
    nickname: r.nickname,
    city: r.city,
    state: r.state,
    conference: r.conf_slug ? { slug: r.conf_slug, abbreviation: r.conf_abbr!, name: r.conf_name! } : null,
    recent: !!r.recent,
  }))
}

export async function findTeam(slug: string) {
  const row = await queryOne<
    {
      id: number
      slug: string
      school_name: string
      nickname: string
      city: string | null
      state: string | null
      conf_abbr: string | null
      conf_name: string | null
    }
  >(
    `SELECT t.id, t.slug, t.school_name, t.nickname, t.city, t.state,
            c.abbreviation AS conf_abbr, c.name AS conf_name
       FROM teams t LEFT JOIN conferences c ON c.id = t.conference_id
      WHERE t.slug = ?`,
    [slug],
  )
  if (!row) return undefined
  return {
    id: row.id,
    slug: row.slug,
    schoolName: row.school_name,
    nickname: row.nickname,
    city: row.city,
    state: row.state,
    conference: row.conf_abbr ? { abbreviation: row.conf_abbr, name: row.conf_name! } : null,
  }
}

/** Seasons in which the team entered a regatta or had a roster, newest first. */
export function teamSeasons(teamId: number) {
  return query<Pick<SeasonRow, 'slug' | 'name'>>(
    `SELECT s.slug, s.name
       FROM seasons s
      WHERE EXISTS (SELECT 1 FROM entries e JOIN regattas r ON r.id = e.regatta_id
                     WHERE e.team_id = ? AND r.season_id = s.id)
         OR EXISTS (SELECT 1 FROM roster_entries re WHERE re.team_id = ? AND re.season_id = s.id)
      ORDER BY s.start_date DESC`,
    [teamId, teamId],
  )
}

export async function teamRegattas(teamId: number, seasonId: number): Promise<TeamRegatta[]> {
  const entries = await query<{
    entry_id: number
    regatta_id: number
    name: string
    singlehanded: 0 | 1
    sailor: EntrySailor | string | null
    position: number | null
    points: number | null
    wins: number | null
    losses: number | null
    ties: number | null
  }>(
    `SELECT e.id AS entry_id, e.regatta_id, e.name, r.singlehanded, ${entrySailorJson('s')} AS sailor, er.position, er.points, er.wins, er.losses, er.ties
       FROM entries e
       JOIN regattas r ON r.id = e.regatta_id
       LEFT JOIN sailors s ON s.id = e.sailor_id
       LEFT JOIN entry_results er ON er.entry_id = e.id
      WHERE e.team_id = ? AND r.season_id = ?
      ORDER BY r.start_date DESC, e.name`,
    [teamId, seasonId],
  )
  const regattaIds = [...new Set(entries.map((e) => e.regatta_id))]
  const [summaries, divisions] = await Promise.all([
    summariesByIds(regattaIds),
    divisionPlacements(entries.map((e) => e.entry_id)),
  ])
  return regattaIds.map((id) => ({
    regatta: summaries.get(id)!,
    entries: entries
      .filter((e) => e.regatta_id === id)
      .map((e) => ({
        name: e.name,
        ...(e.singlehanded ? { sailor: parseEntrySailor(e.sailor) } : {}),
        position: e.position,
        points: e.points,
        divisions: divisions.get(e.entry_id) ?? {},
        ...(e.wins != null ? { record: { wins: e.wins, losses: e.losses!, ties: e.ties! } } : {}),
      })),
  }))
}

/**
 * A team's skippers and crews in one season, with what they sailed for it and where they ranked, best first.
 * `rankingDay` is the rankings to use, if there are any. With `before`, only regattas that had ended by then
 * count. Those in the rankings with the team but not on this season's roster are there too: at the start of
 * one, that's nearly everybody.
 */
export async function teamSailors(
  teamId: number,
  seasonId: number,
  rankingDay: string | null,
  before?: string,
): Promise<Pick<TeamRoster, 'skippers' | 'crews' | 'others'>> {
  const [roster, ranked] = await Promise.all([
    query<{
      slug: string
      name: string
      grad_year: number | null
      skipper_regattas: number
      skipper_races: number
      crew_regattas: number
      crew_races: number
    }>(
      `SELECT s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, s.grad_year,
              COUNT(DISTINCT CASE WHEN rp.role = 'skipper' THEN e.regatta_id END) AS skipper_regattas,
              COUNT(DISTINCT CASE WHEN rp.role = 'skipper' THEN rp.race_id END) AS skipper_races,
              COUNT(DISTINCT CASE WHEN rp.role = 'crew' THEN e.regatta_id END) AS crew_regattas,
              COUNT(DISTINCT CASE WHEN rp.role = 'crew' THEN rp.race_id END) AS crew_races
         FROM roster_entries re
         JOIN sailors s ON s.id = re.sailor_id
         LEFT JOIN (rp_entries rp
                    JOIN entries e ON e.id = rp.entry_id
                    JOIN regattas r ON r.id = e.regatta_id)
           ON rp.sailor_id = s.id AND e.team_id = re.team_id AND r.season_id = re.season_id ${before ? 'AND r.end_date < ?' : ''}
        WHERE re.team_id = ? AND re.season_id = ?
        GROUP BY s.id
        ORDER BY s.last_name, s.first_name`,
      before ? [before, teamId, seasonId] : [teamId, seasonId],
    ),
    rankingDay ? rankedSailors(teamId, rankingDay) : [],
  ])
  const inRole = (role: 'skipper' | 'crew'): TeamSailor[] => {
    const rankOf = new Map(ranked.filter((r) => r.role === role).map((r) => [r.slug, r]))
    const sailed = roster.filter((s) => s[`${role}_races`])
    const onlyRanked = [...rankOf.values()].filter((r) => !sailed.some((s) => s.slug === r.slug))
    const rows = [...sailed.map((s) => ({ ...s, regattas: s[`${role}_regattas`], races: s[`${role}_races`] })), ...onlyRanked.map((r) => ({ ...r, regattas: 0, races: 0 }))]
    return rows
      .map((s) => ({
        sailor: { slug: s.slug, name: s.name },
        gradYear: s.grad_year,
        regattas: s.regattas,
        races: s.races,
        position: rankOf.get(s.slug)?.position ?? null,
        rating: rankOf.get(s.slug)?.rating ?? null,
      }))
      .sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || b.races - a.races || 0)
  }
  const [skippers, crews] = [inRole('skipper'), inRole('crew')]
  const shown = new Set([...skippers, ...crews].map((s) => s.sailor.slug))
  return { skippers, crews, others: roster.filter((s) => !shown.has(s.slug)).map((s) => ({ slug: s.slug, name: s.name })) }
}
