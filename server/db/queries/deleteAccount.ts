/**
 * Deleting your own account. What was only about the account goes with it, by the database's foreign keys: logins,
 * follows, settings, requests, and what it said about practices. What others rely on stays, as if its owner had never
 * had an account: results, regattas and lineups, and in the team hub a sailor's places, which belong to their record.
 */
import type { AccountDeletion, TeamRef } from '../../../shared/types/api'
import { connExec, connQuery, query, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'

/** Where the hub has people, by their sailor record or else by their account. */
const HUB_PLACES = ['hub_event_roster', 'hub_pairs', 'hub_attendance', 'hub_car_people', 'hub_cars', 'hub_channel_members']

const isOnlyAdmin = (admins: { user_id: string }[], userId: string) => admins.length === 1 && admins[0]!.user_id === userId

/** What someone should know before they delete their account. */
export async function beforeDeleting(userId: string): Promise<AccountDeletion> {
  const [admins, onlyManagerOf] = await Promise.all([
    query<{ user_id: string }>('SELECT user_id FROM site_admins'),
    query<TeamRef>(
      `SELECT t.slug, t.school_name AS schoolName FROM team_managers m JOIN teams t ON t.id = m.team_id
        WHERE m.user_id = ? AND NOT EXISTS(SELECT 1 FROM team_managers o WHERE o.team_id = m.team_id AND o.user_id <> m.user_id)
        ORDER BY t.school_name`,
      [userId],
    ),
  ])
  return { onlyAdmin: isOnlyAdmin(admins, userId), onlyManagerOf }
}

/** Returns the teams they managed or sail for, whose hubs show it. */
export function deleteAccount(userId: string): Promise<number[]> {
  return withTransaction(async (conn) => {
    // Locked, so that the last two admins can't both leave at once.
    const admins = await connQuery<{ user_id: string }>(conn, 'SELECT user_id FROM site_admins FOR UPDATE')
    if (isOnlyAdmin(admins, userId)) fail(409, "You're the only site admin. Make someone else one first, under Admin.")
    const [sailor] = await connQuery<{ id: number; team_id: number | null }>(conn, 'SELECT id, team_id FROM sailors WHERE user_id = ? FOR UPDATE', [userId])
    const managed = await connQuery<{ team_id: number }>(conn, 'SELECT team_id FROM team_managers WHERE user_id = ?', [userId])

    // "Not going" goes too, and what it kept them out of would have them back.
    for (const table of ['hub_pairs', 'hub_car_people']) {
      await connExec(
        conn,
        `DELETE l FROM ${table} l JOIN hub_rsvps a ON a.event_id = l.event_id AND a.user_id = ? AND a.answer = 'not_going'
           JOIN hub_events e ON e.id = l.event_id AND e.asks_rsvp
          WHERE l.user_id = ? OR l.sailor_id = ?`,
        [userId, userId, sailor?.id ?? null],
      )
    }
    // Coaches can have a record from when they sailed. IGNORE: where the record has the place already, the account's goes.
    if (sailor) for (const table of HUB_PLACES) await connExec(conn, `UPDATE IGNORE ${table} SET sailor_id = ?, user_id = NULL WHERE user_id = ?`, [sailor.id, userId])

    // Links for a new password, which no foreign key ties to the account.
    await connExec(conn, 'DELETE FROM verification WHERE value = ?', [userId])
    await connExec(conn, 'DELETE FROM `user` WHERE id = ?', [userId])
    return [...new Set([...managed.map((m) => m.team_id), ...(sailor?.team_id ? [sailor.team_id] : [])])]
  })
}
