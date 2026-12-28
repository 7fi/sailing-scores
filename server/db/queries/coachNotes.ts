/**
 * Private notes on a team's sailors. A note is its author's alone unless they share it with the team's coaches, and
 * only for as long as they manage the team. Nobody else can read one or find out that there are any: not captains, not
 * the sailor (even one who is a coach themselves), and not site admins, who get no access by being admins.
 *
 * Every read goes through MAY_READ. A note belongs to the team it was written for, so a sailor's next team never sees
 * it. Someone who stops managing the team loses sight of theirs, and has them back if they return; the ones they
 * shared stay with the coaches, who can then delete them.
 */
import type { CoachNotes, NotedSailor } from '../../../shared/types/api'
import type { CoachNoteInput } from '../../../shared/validation/schemas'
import { exec, query, queryOne } from '../../utils/db'
import { notFound } from '../../utils/params'
import { isManager } from './hub'

/** The user can read note `n`. Takes [userId]. */
const MAY_READ = `EXISTS(SELECT 1 FROM team_managers v WHERE v.team_id = n.team_id AND v.user_id = ?
    AND (n.author_id = v.user_id
         OR (n.shared AND v.role = 'coach' AND NOT EXISTS(SELECT 1 FROM sailors me WHERE me.id = n.sailor_id AND me.user_id = v.user_id))))`

/** Its author manages the team, so it's theirs to change. Otherwise nobody can, and a coach may delete it. */
const AUTHOR_IS_HERE = isManager('n.team_id', 'n.author_id')

/**
 * The sailor with this slug, for someone who manages the team: on it now or in any season, or one they have a note on.
 * (Taking a sailor off a roster, or a merge, can leave a note on somebody the team has no other tie to.)
 */
export function notedSailor(teamId: number, userId: string, slug: string) {
  return queryOne<{ id: number; slug: string; name: string; gradYear: number | null }>(
    `SELECT s.id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, s.grad_year AS gradYear FROM sailors s
      WHERE s.slug = ? AND ${isManager('?', '?')}
        AND (s.team_id = ? OR EXISTS(SELECT 1 FROM roster_entries re WHERE re.sailor_id = s.id AND re.team_id = ?)
             OR EXISTS(SELECT 1 FROM coach_notes n WHERE n.sailor_id = s.id AND n.team_id = ? AND ${MAY_READ}))`,
    [slug, teamId, userId, teamId, teamId, teamId, userId],
  )
}

export async function coachNotes(teamId: number, sailorId: number, userId: string): Promise<Pick<CoachNotes, 'notes' | 'coaches'>> {
  const [notes, coaches] = await Promise.all([
    query<{ id: number; noted_on: string; body: string; shared: 0 | 1; author_id: string; author: string; author_here: 0 | 1 }>(
      `SELECT n.id, n.noted_on, n.body, n.shared, n.author_id, u.name AS author, ${AUTHOR_IS_HERE} AS author_here
         FROM coach_notes n JOIN \`user\` u ON u.id = n.author_id
        WHERE n.team_id = ? AND n.sailor_id = ? AND ${MAY_READ}
        ORDER BY n.noted_on DESC, n.id DESC`,
      [teamId, sailorId, userId],
    ),
    // Who sharing a note shows it to.
    query<{ name: string }>(
      `SELECT u.name FROM team_managers m JOIN \`user\` u ON u.id = m.user_id
        WHERE m.team_id = ? AND m.role = 'coach' AND m.user_id <> ?
          AND NOT EXISTS(SELECT 1 FROM sailors s WHERE s.id = ? AND s.user_id = m.user_id)
        ORDER BY u.name`,
      [teamId, userId, sailorId],
    ),
  ])
  return {
    notes: notes.map((n) => {
      const mine = n.author_id === userId
      return { id: n.id, date: n.noted_on, body: n.body, shared: !!n.shared, author: mine ? null : n.author, mayDelete: mine || !n.author_here }
    }),
    coaches: coaches.map((c) => c.name),
  }
}

/** The sailors the user can read a note on, and how many. */
export function notedSailors(teamId: number, userId: string) {
  return query<NotedSailor>(
    `SELECT s.id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, COUNT(*) AS notes
       FROM coach_notes n JOIN sailors s ON s.id = n.sailor_id
      WHERE n.team_id = ? AND ${MAY_READ}
      GROUP BY s.id, s.slug, s.first_name, s.last_name
      ORDER BY s.last_name, s.first_name, s.id`,
    [teamId, userId],
  )
}

export async function addNote(teamId: number, sailorId: number, userId: string, { date, body, shared }: CoachNoteInput) {
  await exec('INSERT INTO coach_notes (team_id, sailor_id, author_id, noted_on, body, shared) VALUES (?, ?, ?, ?, ?, ?)', [teamId, sailorId, userId, date, body, shared])
}

/** Change a note of the user's own. */
export async function updateNote(teamId: number, sailorId: number, userId: string, noteId: number, { date, body, shared }: CoachNoteInput) {
  const { affectedRows } = await exec(
    'UPDATE coach_notes SET noted_on = ?, body = ?, shared = ? WHERE id = ? AND team_id = ? AND sailor_id = ? AND author_id = ?',
    [date, body, shared, noteId, teamId, sailorId, userId],
  )
  if (!affectedRows) notFound('Note')
}

/** Delete a note of the user's own, or for a coach a shared one whose author has left the team. */
export async function deleteNote(teamId: number, sailorId: number, userId: string, noteId: number) {
  const { affectedRows } = await exec(
    `DELETE n FROM coach_notes n
      WHERE n.id = ? AND n.team_id = ? AND n.sailor_id = ? AND ${MAY_READ} AND (n.author_id = ? OR NOT ${AUTHOR_IS_HERE})`,
    [noteId, teamId, sailorId, userId, userId],
  )
  if (!affectedRows) notFound('Note')
}
