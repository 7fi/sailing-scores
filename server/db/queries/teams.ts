import type { Division } from '../../../shared/scoring'
import { query, queryOne } from '../../utils/db'
import type { SeasonRow } from '../types'
import type { RosterRow, TeamListItem, TeamRegatta } from '../../../shared/types/api'
import { divisionPlacements, summariesByIds } from './regattas'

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
       SELECT season_id, MAX(start_date) AS last FROM regattas WHERE start_date <= CURRENT_DATE() GROUP BY season_id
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
    position: number | null
    points: number | null
    wins: number | null
    losses: number | null
    ties: number | null
  }>(
    `SELECT e.id AS entry_id, e.regatta_id, e.name, er.position, er.points, er.wins, er.losses, er.ties
       FROM entries e
       JOIN regattas r ON r.id = e.regatta_id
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
        position: e.position,
        points: e.points,
        divisions: divisions.get(e.entry_id) ?? {},
        ...(e.wins != null ? { record: { wins: e.wins, losses: e.losses!, ties: e.ties! } } : {}),
      })),
  }))
}

/** The team's roster for one season, with what each sailor sailed for the team that season. */
export async function seasonRoster(teamId: number, seasonId: number): Promise<RosterRow[]> {
  const rows = await query<{
    slug: string
    first_name: string
    last_name: string
    grad_year: number | null
    regattas: number
    skipper_races: number
    crew_races: number
  }>(
    `SELECT s.slug, s.first_name, s.last_name, s.grad_year,
            COUNT(DISTINCT e.regatta_id) AS regattas,
            COUNT(DISTINCT CASE WHEN rp.role = 'skipper' THEN rp.race_id END) AS skipper_races,
            COUNT(DISTINCT CASE WHEN rp.role = 'crew' THEN rp.race_id END) AS crew_races
       FROM roster_entries re
       JOIN sailors s ON s.id = re.sailor_id
       LEFT JOIN (rp_entries rp
                  JOIN entries e ON e.id = rp.entry_id
                  JOIN regattas r ON r.id = e.regatta_id)
         ON rp.sailor_id = s.id AND e.team_id = re.team_id AND r.season_id = re.season_id
      WHERE re.team_id = ? AND re.season_id = ?
      GROUP BY s.id
      ORDER BY s.grad_year, s.last_name, s.first_name`,
    [teamId, seasonId],
  )
  return rows.map((r) => ({
    slug: r.slug,
    name: `${r.first_name} ${r.last_name}`,
    gradYear: r.grad_year,
    regattas: r.regattas,
    skipperRaces: r.skipper_races,
    crewRaces: r.crew_races,
  }))
}
