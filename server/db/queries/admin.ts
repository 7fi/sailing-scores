import { query, queryOne } from '../../utils/db'
import { fail } from '../../utils/http'
import type { AdminUser, ManagerRole, TeamRef } from '../../../shared/types/api'
import { parseTeamRef, teamRefJson } from './teamRef'

/** Accounts for /admin/users, newest first, filtered by name or email. */
export async function listUsers(search: string, limit = 200): Promise<{ users: AdminUser[]; total: number }> {
  const like = `%${search.replace(/[%_\\]/g, '\\$&')}%`
  const where = search ? 'WHERE u.name LIKE ? OR u.email LIKE ?' : ''
  const params = search ? [like, like] : []
  const [rows, total] = await Promise.all([
    query<{
      id: string
      name: string
      email: string
      created_at: Date
      profile_slug: string | null
      admin: 0 | 1
      sailor_slug: string | null
      sailor_name: string | null
    }>(
      `SELECT u.id, u.name, u.email, u.createdAt AS created_at, COALESCE(s.slug, p.slug) AS profile_slug,
              sa.user_id IS NOT NULL AS admin, s.slug AS sailor_slug, CONCAT(s.first_name, ' ', s.last_name) AS sailor_name
         FROM \`user\` u
         LEFT JOIN profiles p ON p.user_id = u.id
         LEFT JOIN sailors s ON s.user_id = u.id
         LEFT JOIN site_admins sa ON sa.user_id = u.id
        ${where}
        ORDER BY u.createdAt DESC
        LIMIT ?`,
      [...params, limit],
    ),
    queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM \`user\` u ${where}`, params),
  ])
  const roles = rows.length
    ? await query<{ user_id: string; role: ManagerRole; team: TeamRef | string }>(
        `SELECT m.user_id, m.role, ${teamRefJson('t')} AS team
           FROM team_managers m JOIN teams t ON t.id = m.team_id
          WHERE m.user_id IN (?) ORDER BY t.school_name`,
        [rows.map((r) => r.id)],
      )
    : []
  return {
    total: total!.n,
    users: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      createdAt: new Date(r.created_at).toISOString(),
      profileSlug: r.profile_slug,
      admin: !!r.admin,
      teams: roles.filter((m) => m.user_id === r.id).map((m) => ({ ...parseTeamRef(m.team)!, role: m.role })),
      sailor: r.sailor_slug ? { slug: r.sailor_slug, name: r.sailor_name! } : null,
    })),
  }
}

export async function setSiteAdmin(actorId: string, userId: string, admin: boolean) {
  const user = await queryOne<{ id: string }>('SELECT id FROM `user` WHERE id = ?', [userId])
  if (!user) fail(404, 'User not found.')
  if (!admin && userId === actorId) fail(400, "You can't remove your own admin role. Ask another admin.")
  if (admin) await query('INSERT IGNORE INTO site_admins (user_id) VALUES (?)', [userId])
  else await query('DELETE FROM site_admins WHERE user_id = ?', [userId])
}
