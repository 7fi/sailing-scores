import type { Division } from '../../../shared/scoring'
import { query } from '../../utils/db'
import type { RegattaStatus, SailorPartner, SailorResult, SailorVenue, TeamRef } from '../../../shared/types/api'
import { parseTeamRef, teamRefJson } from './teamRef'

/**
 * Every boat a sailor sailed in, newest first: one row per regatta, division and role,
 * joined to the division and overall placement of that entry. A team racing regatta is one row per
 * role, with the team's record in the races they sailed.
 */
export async function sailorResults(sailorId: number, limit?: number): Promise<SailorResult[]> {
  const rows = await query<{
    regatta_slug: string
    season_slug: string
    regatta_name: string
    start_date: string
    status: RegattaStatus
    entry_count: number
    entry_name: string
    team: TeamRef | string
    boat_division: Division | null
    role: 'skipper' | 'crew'
    races: string
    division_position: number | null
    overall_position: number | null
    team_racing: 0 | 1
    wins: number | null
    losses: number | null
    ties: number | null
  }>(
    `SELECT ANY_VALUE(r.slug) AS regatta_slug, ANY_VALUE(s.slug) AS season_slug, ANY_VALUE(r.name) AS regatta_name,
            ANY_VALUE(r.start_date) AS start_date, ANY_VALUE(r.status) AS status, ANY_VALUE(r.entry_count) AS entry_count,
            ANY_VALUE(e.name) AS entry_name, ANY_VALUE(${teamRefJson('t')}) AS team,
            IF(r.scoring = 'team', NULL, ra.division) AS boat_division, rp.role,
            GROUP_CONCAT(CONCAT(ra.number, ':', COALESCE(f.points, '')) ORDER BY ra.number) AS races,
            ANY_VALUE(edr.position) AS division_position, ANY_VALUE(er.position) AS overall_position,
            ANY_VALUE(r.scoring) = 'team' AS team_racing,
            SUM(rd.counted AND tr.result = IF(tr.entry1_id = e.id, 'team1', 'team2')) AS wins,
            SUM(rd.counted AND tr.result = IF(tr.entry1_id = e.id, 'team2', 'team1')) AS losses,
            SUM(rd.counted AND tr.result = 'tie') AS ties
       FROM rp_entries rp
       JOIN races ra ON ra.id = rp.race_id
       JOIN entries e ON e.id = rp.entry_id
       JOIN teams t ON t.id = e.team_id
       JOIN regattas r ON r.id = e.regatta_id
       JOIN seasons s ON s.id = r.season_id
       LEFT JOIN finishes f ON f.race_id = rp.race_id AND f.entry_id = rp.entry_id
       LEFT JOIN entry_division_results edr ON edr.entry_id = e.id AND edr.division = ra.division
       LEFT JOIN entry_results er ON er.entry_id = e.id
       LEFT JOIN team_races tr ON tr.regatta_id = r.id AND tr.number = ra.number
       LEFT JOIN team_rounds rd ON rd.id = tr.round_id
      WHERE rp.sailor_id = ?
      GROUP BY e.id, boat_division, rp.role
      ORDER BY start_date DESC, regatta_name, boat_division, rp.role
      ${limit ? 'LIMIT ?' : ''}`,
    limit ? [sailorId, limit] : [sailorId],
  )
  return rows.map((r) => ({
    regatta: {
      slug: r.regatta_slug,
      season: r.season_slug,
      name: r.regatta_name,
      startDate: r.start_date,
      status: r.status,
      entryCount: r.entry_count,
    },
    entryName: r.entry_name,
    team: parseTeamRef(r.team)!,
    division: r.boat_division,
    role: r.role,
    ...(r.team_racing ? { record: { wins: r.wins ?? 0, losses: r.losses ?? 0, ties: r.ties ?? 0 } } : {}),
    races: r.races.split(',').map((pair) => {
      const [n, p] = pair.split(':')
      return { number: Number(n), points: p ? Number(p) : null }
    }),
    divisionPosition: r.division_position,
    overallPosition: r.overall_position,
  }))
}

/** Everywhere a sailor has raced, most races first. Regattas without a venue are left out. */
export const sailorVenues = (sailorId: number) =>
  query<SailorVenue>(
    `SELECT v.slug, v.name, COUNT(DISTINCT r.id) AS regattas, COUNT(DISTINCT rp.race_id) AS races
       FROM rp_entries rp
       JOIN entries e ON e.id = rp.entry_id
       JOIN regattas r ON r.id = e.regatta_id
       JOIN venues v ON v.id = r.venue_id
      WHERE rp.sailor_id = ?
      GROUP BY v.id
      ORDER BY races DESC, regattas DESC, v.name`,
    [sailorId],
  )

/** Everyone a sailor has shared a boat with, most races first. */
export async function sailorPartners(sailorId: number): Promise<SailorPartner[]> {
  const rows = await query<{ slug: string; name: string; roles: string; races: number }>(
    `SELECT s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, GROUP_CONCAT(DISTINCT other.role ORDER BY other.role) AS roles,
            COUNT(DISTINCT rp.race_id) AS races
       FROM rp_entries rp
       JOIN rp_entries other ON other.race_id = rp.race_id AND other.entry_id = rp.entry_id AND other.sailor_id <> rp.sailor_id
       JOIN sailors s ON s.id = other.sailor_id
      WHERE rp.sailor_id = ?
      GROUP BY s.id
      ORDER BY races DESC, name`,
    [sailorId],
  )
  return rows.map((r) => ({ ...r, roles: r.roles.split(',') as SailorPartner['roles'] }))
}
