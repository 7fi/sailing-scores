/**
 * Requests to manage a team. Site admins decide them, and so do the team's managers, except that only a coach (or an
 * admin) can make someone a coach: coaches see the notes other coaches share, which captains and managers don't.
 */
import { REQUEST_LIMITS } from '../../../shared/validation/constants'
import type { ManagerRole, TeamRef, TeamRequest } from '../../../shared/types/api'
import { dateRange } from '../../../shared/utils/format'
import { sharedDomain } from '../../../shared/utils/emailDomain'
import type { TeamRequestInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, exec, query, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { list } from '../statements'
import { isSiteAdmin } from './access'
import { parseTeamRef, teamRefJson } from './teamRef'

/** `user` (an expression, used twice) can decide request `q`. */
export const mayDecide = (user: string) => `(EXISTS(SELECT 1 FROM site_admins a WHERE a.user_id = ${user})
    OR EXISTS(SELECT 1 FROM team_managers d WHERE d.team_id = q.team_id AND d.user_id = ${user} AND (d.role = 'coach' OR q.role <> 'coach')))`

export async function mayMakeCoach(userId: string, teamId: number): Promise<boolean> {
  const [coach] = await query("SELECT 1 FROM team_managers WHERE team_id = ? AND user_id = ? AND role = 'coach'", [teamId, userId])
  return !!coach || isSiteAdmin(userId)
}

/** The user's own open requests. */
export const openRequests = (userId: string) =>
  query<TeamRef & { role: ManagerRole }>(
    `SELECT t.slug, t.school_name AS schoolName, q.role FROM team_requests q JOIN teams t ON t.id = q.team_id
      WHERE q.user_id = ? AND q.status = 'pending' ORDER BY q.created_at`,
    [userId],
  )

export const requestsWaiting = (userId: string) =>
  query<{ team: string; count: number }>(
    `SELECT t.slug AS team, COUNT(*) AS count FROM team_requests q JOIN teams t ON t.id = q.team_id
      WHERE q.status = 'pending' AND ${mayDecide('?')} GROUP BY t.slug`,
    [userId, userId],
  )

/** The requests a user can decide, oldest first, on one team if it's given, with what helps to tell whether they're real. */
export async function requestsToReview(userId: string, team?: string): Promise<TeamRequest[]> {
  const rows = await query<{
    id: number; team_id: number; team: TeamRef | string; role: ManagerRole; note: string; created_at: Date
    user_id: string; name: string; email: string; confirmed: 0 | 1; since: Date; refused: number
  }>(
    `SELECT q.id, q.team_id, ${teamRefJson('t')} AS team, q.role, q.note, q.created_at,
            u.id AS user_id, u.name, u.email, u.emailVerified AS confirmed, u.createdAt AS since,
            (SELECT COUNT(*) FROM team_requests x WHERE x.user_id = q.user_id AND x.team_id = q.team_id AND x.status = 'rejected') AS refused
       FROM team_requests q JOIN teams t ON t.id = q.team_id JOIN \`user\` u ON u.id = q.user_id
      WHERE q.status = 'pending' AND ${mayDecide('?')} ${team ? 'AND t.slug = ?' : ''}
      ORDER BY q.created_at, q.id`,
    [userId, userId, ...(team ? [team] : [])],
  )
  if (!rows.length) return []
  const users = list(rows.map((r) => r.user_id))
  const teams = list([...new Set(rows.map((r) => r.team_id))])
  const [sailors, manages, managers, addresses] = await Promise.all([
    query<{ user_id: string; slug: string; name: string; grad_year: number | null; school_name: string | null }>(
      `SELECT s.user_id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, s.grad_year, t.school_name
         FROM sailors s LEFT JOIN teams t ON t.id = s.team_id WHERE s.user_id IN (?)`,
      [users],
    ),
    query<TeamRef & { user_id: string; role: ManagerRole }>(
      `SELECT m.user_id, t.slug, t.school_name AS schoolName, m.role FROM team_managers m JOIN teams t ON t.id = m.team_id
        WHERE m.user_id IN (?) ORDER BY t.school_name`,
      [users],
    ),
    query<{ team_id: number; name: string; role: ManagerRole }>(
      `SELECT m.team_id, u.name, m.role FROM team_managers m JOIN \`user\` u ON u.id = m.user_id
        WHERE m.team_id IN (?) ORDER BY FIELD(m.role, 'coach', 'captain', 'manager'), u.name`,
      [teams],
    ),
    // Everyone known to be on the team: its managers, and sailors whose record is linked to an account.
    query<{ team_id: number; email: string }>(
      `SELECT m.team_id, u.email FROM team_managers m JOIN \`user\` u ON u.id = m.user_id WHERE m.team_id IN (?) AND u.emailVerified
       UNION
       SELECT s.team_id, u.email FROM sailors s JOIN \`user\` u ON u.id = s.user_id WHERE s.team_id IN (?) AND u.emailVerified`,
      [teams, teams],
    ),
  ])
  return rows.map((r) => {
    const sailor = sailors.find((s) => s.user_id === r.user_id)
    return {
      id: r.id,
      team: parseTeamRef(r.team)!,
      role: r.role,
      note: r.note,
      createdAt: new Date(r.created_at).toISOString(),
      refused: r.refused,
      managers: managers.filter((m) => m.team_id === r.team_id).map(({ name, role }) => ({ name, role })),
      user: {
        name: r.name,
        email: r.email,
        confirmed: !!r.confirmed,
        since: new Date(r.since).toISOString(),
        sailor: sailor ? { slug: sailor.slug, name: sailor.name, gradYear: sailor.grad_year, school: sailor.school_name } : null,
        manages: manages.filter((m) => m.user_id === r.user_id).map(({ slug, schoolName, role }) => ({ slug, schoolName, role })),
        domain: sharedDomain(r.email, addresses.filter((a) => a.team_id === r.team_id).map((a) => a.email).filter((e) => e !== r.email)),
      },
    }
  })
}

/** Ask to manage a team. One open request per team, and limits on asking again and on asking everyone. */
export function askToManage(userId: string, input: TeamRequestInput) {
  return withTransaction(async (conn) => {
    // One at a time for each person, so that two at once can't get past the limits.
    await connQuery(conn, 'SELECT id FROM `user` WHERE id = ? FOR UPDATE', [userId])
    const [team] = await connQuery<{ id: number; manages: 0 | 1 }>(
      conn,
      'SELECT id, EXISTS(SELECT 1 FROM team_managers m WHERE m.team_id = t.id AND m.user_id = ?) AS manages FROM teams t WHERE slug = ?',
      [userId, input.team],
    )
    if (!team) notFound('Team')
    if (team.manages) fail(409, 'You already manage this team.')
    const [past] = await connQuery<{ here: number | null; open: number | null; lately: number | null; again: string | null }>(
      conn,
      `SELECT SUM(status = 'pending' AND team_id = ?) AS here, SUM(status = 'pending') AS open,
              SUM(created_at > NOW() - INTERVAL 30 DAY) AS lately,
              DATE(MAX(IF(status = 'rejected' AND team_id = ? AND decided_at > NOW() - INTERVAL ? DAY, decided_at + INTERVAL ? DAY, NULL))) AS again
         FROM team_requests WHERE user_id = ?`,
      [team.id, team.id, REQUEST_LIMITS.waitDays, REQUEST_LIMITS.waitDays, userId],
    )
    // The sums are null for someone who has never asked.
    const { here, again } = past!
    const [open, lately] = [past!.open ?? 0, past!.lately ?? 0]
    if (here) fail(409, 'You have already asked to manage this team.')
    if (again) fail(409, `This was turned down not long ago. You can ask again on ${dateRange(again, again)}.`)
    if (open >= REQUEST_LIMITS.open) fail(409, `You're waiting to hear about ${open} teams already.`)
    if (lately >= REQUEST_LIMITS.perMonth) fail(429, "You've asked about a lot of teams this month. Try again later.")
    await connExec(conn, 'INSERT INTO team_requests (team_id, user_id, role, note) VALUES (?, ?, ?, ?)', [team.id, userId, input.role, input.note])
  })
}

export async function withdrawRequest(userId: string, team: string) {
  await exec(
    `UPDATE team_requests q JOIN teams t ON t.id = q.team_id SET q.status = 'withdrawn', q.decided_at = NOW()
      WHERE q.user_id = ? AND t.slug = ? AND q.status = 'pending'`,
    [userId, team],
  )
}

export function decideRequest(requestId: number, deciderId: string, approve: boolean) {
  return withTransaction(async (conn) => {
    const [request] = await connQuery<{ team_id: number; user_id: string; role: ManagerRole; status: string; allowed: 0 | 1 }>(
      conn,
      `SELECT q.team_id, q.user_id, q.role, q.status, ${mayDecide('?')} AS allowed FROM team_requests q WHERE q.id = ? FOR UPDATE`,
      [deciderId, deciderId, requestId],
    )
    // The same answer for one that isn't theirs, so that nobody can tell who has asked.
    if (!request?.allowed) notFound('Request')
    if (request.status !== 'pending') fail(409, 'This request has already been decided.')
    if (approve) await setManager(conn, request.team_id, request.user_id, request.role)
    await closeRequest(conn, request.team_id, request.user_id, approve ? 'approved' : 'rejected', deciderId)
  })
}

export const setManager = (conn: Conn, teamId: number, userId: string, role: ManagerRole) =>
  connExec(
    conn,
    'INSERT INTO team_managers (team_id, user_id, role) VALUES (?, ?, ?) AS new ON DUPLICATE KEY UPDATE role = new.role',
    [teamId, userId, role],
  )

export const closeRequest = (conn: Conn, teamId: number, userId: string, status: 'approved' | 'rejected', by: string) =>
  connExec(conn, "UPDATE team_requests SET status = ?, decided_by = ?, decided_at = NOW() WHERE team_id = ? AND user_id = ? AND status = 'pending'", [
    status, by, teamId, userId,
  ])
