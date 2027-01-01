/**
 * What people write from the contact page (/contact), for site admins to read at /admin/feedback.
 *
 * What someone wrote is theirs and the admins' alone. MySQL's errors carry the whole statement with its values, so one
 * from here is never logged as it is.
 */
import type { Feedback } from '../../../shared/types/api'
import type { FeedbackInput } from '../../../shared/validation/schemas'
import { exec, query, queryOne } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'

/** How many of those that are done the page lists. */
const DONE_SHOWN = 100

export async function addFeedback(userId: string | null, { kind, message, email, page }: FeedbackInput) {
  try {
    await exec('INSERT INTO feedback (kind, message, email, page, user_id) VALUES (?, ?, ?, ?, ?)', [kind, message, email, page, userId])
  } catch (err) {
    console.error('Could not save a message from the contact page:', (err as { code?: string }).code ?? 'unknown error')
    fail(500, "Your message couldn't be saved. Try again in a while.")
  }
}

/** Those waiting, oldest first, or the latest that are done. */
export async function listFeedback(done: boolean): Promise<Feedback[]> {
  const rows = await query<{
    id: number; kind: Feedback['kind']; message: string; email: string | null; page: string | null; created_at: Date; name: string | null; account: string | null
  }>(
    `SELECT f.id, f.kind, f.message, f.email, f.page, f.created_at, u.name, u.email AS account
       FROM feedback f LEFT JOIN \`user\` u ON u.id = f.user_id
      WHERE ${done ? 'f.done_at IS NOT NULL ORDER BY f.done_at DESC, f.id DESC LIMIT ?' : 'f.done_at IS NULL ORDER BY f.created_at, f.id'}`,
    done ? [DONE_SHOWN] : [],
  )
  return rows.map((f) => ({
    id: f.id, kind: f.kind, message: f.message, email: f.email, page: f.page, createdAt: new Date(f.created_at).toISOString(),
    from: f.name && f.account ? { name: f.name, email: f.account } : null,
  }))
}

/** How many are waiting for an admin. */
export const feedbackWaiting = async () => (await queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM feedback WHERE done_at IS NULL'))!.n

export async function setFeedbackDone(id: number, done: boolean) {
  const { affectedRows } = await exec(`UPDATE feedback SET done_at = ${done ? 'COALESCE(done_at, NOW())' : 'NULL'} WHERE id = ?`, [id])
  if (!affectedRows) notFound('Message')
}

export async function deleteFeedback(id: number) {
  await exec('DELETE FROM feedback WHERE id = ?', [id])
}
