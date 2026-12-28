/** Team managers, edited by the team's managers and admins. Their season rosters are in rosters.ts. */
import type { ManagerRole, TeamManagers } from '../../../shared/types/api'
import { query, queryOne, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { closeRequest, mayMakeCoach, setManager } from './teamRequests'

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

/** Add a manager by email, or change their role if they already are one. That answers their own request too, if they made one. */
export async function addManager(teamId: number, email: string, role: ManagerRole, by: string) {
  if (role === 'coach' && !(await mayMakeCoach(by, teamId))) fail(403, 'Only a coach of the team or a site admin can make someone a coach.')
  const user = await queryOne<{ id: string }>('SELECT id FROM `user` WHERE email = ?', [email])
  if (!user) fail(422, 'No account uses that email. Ask them to sign up first.')
  await withTransaction(async (conn) => {
    await setManager(conn, teamId, user.id, role)
    await closeRequest(conn, teamId, user.id, 'approved', by)
  })
}

export async function removeManager(teamId: number, userId: string) {
  await query('DELETE FROM team_managers WHERE team_id = ? AND user_id = ?', [teamId, userId])
}
