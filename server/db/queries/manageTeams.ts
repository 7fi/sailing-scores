/** Team managers, edited by the team's managers and admins. Their season rosters are in rosters.ts. */
import type { ManagerRole, TeamManagers } from '../../../shared/types/api'
import { query, queryOne } from '../../utils/db'
import { fail } from '../../utils/http'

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
