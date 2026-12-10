/** Team managers and season rosters, edited by the team's managers and admins. */
import type { ManageRoster, ManagerRole, TeamManagers } from '../../../shared/types/api'
import { nextSlug, slugify } from '../../../shared/utils/slug'
import { connExec, connQuery, query, queryOne, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import type { SeasonRow } from '../types'

export async function teamManagers(teamId: number): Promise<TeamManagers> {
  const managers = await query<{ userId: string; name: string; email: string; role: ManagerRole }>(
    `SELECT u.id AS userId, u.name, u.email, m.role
       FROM team_managers m JOIN \`user\` u ON u.id = m.user_id
      WHERE m.team_id = ?
      ORDER BY FIELD(m.role, 'coach', 'captain', 'manager'), u.name`,
    [teamId],
  )
  return { managers }
}

/** Add a manager by email, or change their role if they already are one. */
export async function addManager(teamId: number, email: string, role: ManagerRole) {
  const user = await queryOne<{ id: string }>('SELECT id FROM `user` WHERE email = ?', [email])
  if (!user) fail(422, 'No account uses that email. Ask them to sign up first.')
  await query(
    `INSERT INTO team_managers (team_id, user_id, role) VALUES (?, ?, ?) AS new
     ON DUPLICATE KEY UPDATE role = new.role`,
    [teamId, user.id, role],
  )
}

export async function removeManager(teamId: number, userId: string) {
  await query('DELETE FROM team_managers WHERE team_id = ? AND user_id = ?', [teamId, userId])
}

export async function findSeasonOrFail(slug: string): Promise<SeasonRow> {
  const season = await queryOne<SeasonRow>('SELECT id, slug, name, start_date, end_date FROM seasons WHERE slug = ?', [slug])
  if (!season) notFound('Season')
  return season
}

export async function manageRoster(
  teamId: number,
  season: SeasonRow,
  seasons: ManageRoster['seasons'],
): Promise<ManageRoster> {
  const [roster, others] = await Promise.all([
    query<{ id: number; slug: string; first_name: string; last_name: string; grad_year: number | null; claimed: 0 | 1; races: number }>(
      `SELECT s.id, s.slug, s.first_name, s.last_name, s.grad_year, s.user_id IS NOT NULL AS claimed,
              (SELECT COUNT(*) FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
                WHERE rp.sailor_id = s.id AND e.team_id = re.team_id AND r.season_id = re.season_id) AS races
         FROM roster_entries re JOIN sailors s ON s.id = re.sailor_id
        WHERE re.team_id = ? AND re.season_id = ?
        ORDER BY s.grad_year, s.last_name, s.first_name`,
      [teamId, season.id],
    ),
    query<{ id: number; slug: string; first_name: string; last_name: string; grad_year: number | null }>(
      `SELECT s.id, s.slug, s.first_name, s.last_name, s.grad_year
         FROM sailors s
        WHERE s.team_id = ?
          AND NOT EXISTS(SELECT 1 FROM roster_entries re WHERE re.sailor_id = s.id AND re.team_id = ? AND re.season_id = ?)
        ORDER BY s.grad_year DESC, s.last_name, s.first_name`,
      [teamId, teamId, season.id],
    ),
  ])
  const name = (s: { first_name: string; last_name: string }) => `${s.first_name} ${s.last_name}`
  return {
    season: { slug: season.slug, name: season.name },
    seasons,
    roster: roster.map((s) => ({ id: s.id, slug: s.slug, name: name(s), gradYear: s.grad_year, claimed: !!s.claimed, races: s.races })),
    others: others.map((s) => ({ id: s.id, slug: s.slug, name: name(s), gradYear: s.grad_year })),
  }
}

/** Put existing sailors on the roster. They must be on this team now (sailors.team_id). */
export async function addToRoster(teamId: number, seasonId: number, sailorIds: number[]) {
  const ok = await query<{ id: number }>('SELECT id FROM sailors WHERE team_id = ? AND id IN (?)', [teamId, sailorIds])
  if (ok.length !== new Set(sailorIds).size) fail(422, 'Only sailors on this team can be added to its roster.')
  await query('INSERT IGNORE INTO roster_entries (team_id, season_id, sailor_id) VALUES ?', [
    ok.map((s) => [teamId, seasonId, s.id]),
  ])
}

/** Create a sailor on this team and put them on the roster. */
export function createSailor(
  teamId: number,
  seasonId: number,
  input: { firstName: string; lastName: string; gradYear: number | null; gender: 'M' | 'F' | 'X' | null },
) {
  return withTransaction(async (conn) => {
    const base = slugify(`${input.firstName} ${input.lastName}`) || 'sailor'
    const taken = await connQuery<{ slug: string }>(conn, 'SELECT slug FROM sailors WHERE slug LIKE ? FOR UPDATE', [`${base}%`])
    const slug = nextSlug(base, taken.map((t) => t.slug))
    const result = await connExec(
      conn,
      'INSERT INTO sailors (slug, first_name, last_name, grad_year, gender, team_id) VALUES (?, ?, ?, ?, ?, ?)',
      [slug, input.firstName, input.lastName, input.gradYear, input.gender, teamId],
    )
    await connExec(conn, 'INSERT INTO roster_entries (team_id, season_id, sailor_id) VALUES (?, ?, ?)', [
      teamId,
      seasonId,
      result.insertId,
    ])
    return { slug }
  })
}

/** Take a sailor off a season's roster, unless they already have RP for the team that season. */
export async function removeFromRoster(teamId: number, seasonId: number, sailorId: number) {
  const sailed = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
      WHERE rp.sailor_id = ? AND e.team_id = ? AND r.season_id = ?`,
    [sailorId, teamId, seasonId],
  )
  if (sailed!.n) fail(409, 'This sailor is in RP for the team this season, so they stay on the roster.')
  await query('DELETE FROM roster_entries WHERE team_id = ? AND season_id = ? AND sailor_id = ?', [teamId, seasonId, sailorId])
}
