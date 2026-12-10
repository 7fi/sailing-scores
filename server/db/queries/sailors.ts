import type { Division } from '../../../shared/scoring'
import { query, queryOne } from '../../utils/db'
import type { RegattaStatus, SailorResult, TeamRef } from '../../../shared/types/api'
import { parseTeamRef, teamRefJson } from './teamRef'

export async function findSailor(slug: string) {
  const row = await queryOne<
    {
      id: number
      slug: string
      first_name: string
      last_name: string
      grad_year: number | null
      team_slug: string | null
      school_name: string | null
      nickname: string | null
      claimed: 0 | 1
    }
  >(
    `SELECT sa.id, sa.slug, sa.first_name, sa.last_name, sa.grad_year, sa.user_id IS NOT NULL AS claimed,
            t.slug AS team_slug, t.school_name, t.nickname
       FROM sailors sa LEFT JOIN teams t ON t.id = sa.team_id
      WHERE sa.slug = ?`,
    [slug],
  )
  if (!row) return undefined
  return {
    id: row.id,
    slug: row.slug,
    name: `${row.first_name} ${row.last_name}`,
    gradYear: row.grad_year,
    team: row.team_slug
      ? { slug: row.team_slug, schoolName: row.school_name!, nickname: row.nickname! }
      : null,
    /** Linked to a user account. Which one stays private. */
    claimed: !!row.claimed,
  }
}

/**
 * Every boat a sailor sailed in, newest first: one row per regatta, division and role,
 * joined to the division and overall placement of that entry.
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
    division: Division
    role: 'skipper' | 'crew'
    races: string
    division_position: number | null
    overall_position: number | null
  }>(
    `SELECT ANY_VALUE(r.slug) AS regatta_slug, ANY_VALUE(s.slug) AS season_slug, ANY_VALUE(r.name) AS regatta_name,
            ANY_VALUE(r.start_date) AS start_date, ANY_VALUE(r.status) AS status, ANY_VALUE(r.entry_count) AS entry_count,
            ANY_VALUE(e.name) AS entry_name, ANY_VALUE(${teamRefJson('t')}) AS team,
            ra.division, rp.role,
            GROUP_CONCAT(CONCAT(ra.number, ':', COALESCE(f.points, '')) ORDER BY ra.number) AS races,
            ANY_VALUE(edr.position) AS division_position, ANY_VALUE(er.position) AS overall_position
       FROM rp_entries rp
       JOIN races ra ON ra.id = rp.race_id
       JOIN entries e ON e.id = rp.entry_id
       JOIN teams t ON t.id = e.team_id
       JOIN regattas r ON r.id = e.regatta_id
       JOIN seasons s ON s.id = r.season_id
       LEFT JOIN finishes f ON f.race_id = rp.race_id AND f.entry_id = rp.entry_id
       LEFT JOIN entry_division_results edr ON edr.entry_id = e.id AND edr.division = ra.division
       LEFT JOIN entry_results er ON er.entry_id = e.id
      WHERE rp.sailor_id = ?
      GROUP BY e.id, ra.division, rp.role
      ORDER BY start_date DESC, regatta_name, ra.division, rp.role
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
    division: r.division,
    role: r.role,
    races: r.races.split(',').map((pair) => {
      const [n, p] = pair.split(':')
      return { number: Number(n), points: p ? Number(p) : null }
    }),
    divisionPosition: r.division_position,
    overallPosition: r.overall_position,
  }))
}
