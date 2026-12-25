/** Keep a stored regatta's notices (regatta_notices) the same as its notice board on techscore. */
import type mysql from 'mysql2/promise'
import { parseNoticesPage, type Notice } from './noticesPage'
import { fileExists, getPage, type Validators } from './techscore'

type Stored = Notice & { available: boolean }

/**
 * Fetch the board if it changed since `validators`, and store it with its new validators. Techscore can
 * list files it doesn't have, so each file is looked up when the board changes, and again while any is
 * missing. `recheck` looks them all up whatever changed. Returns a line for the log, or null if nothing changed.
 */
export async function syncNotices(
  conn: mysql.Connection,
  key: string,
  { validators, recheck, dryRun }: { validators: Validators | undefined; recheck: boolean; dryRun: boolean },
): Promise<string | null> {
  const [[regatta]] = await conn.query<mysql.RowDataPacket[]>('SELECT id FROM regattas WHERE source_key = ?', [key])
  if (!regatta) return null
  const [rows] = await conn.query<mysql.RowDataPacket[]>(
    'SELECT title, url, races, description, available FROM regatta_notices WHERE regatta_id = ? ORDER BY position',
    [regatta.id],
  )
  const stored = rows.map((r) => ({ ...r, available: !!r.available }) as Stored)

  const page = await getPage(`${key}/notices/`, validators)
  if (page.status === 'missing' && !stored.length && !validators) return null
  if (page.status === 'unchanged' && !recheck && stored.every((n) => n.available)) return null
  const notices = page.status === 'changed' ? parseNoticesPage(page.html, key) : page.status === 'unchanged' ? stored : []
  const now: Stored[] = await Promise.all(
    notices.map(async ({ title, url, races, description }) => ({ title, url, races, description, available: await fileExists(url) })),
  )
  const same = JSON.stringify(now) === JSON.stringify(stored)

  if (!dryRun && (!same || page.status !== 'unchanged')) {
    await conn.beginTransaction()
    if (!same) {
      await conn.query('DELETE FROM regatta_notices WHERE regatta_id = ?', [regatta.id])
      if (now.length) {
        await conn.query('INSERT INTO regatta_notices (regatta_id, position, title, url, races, description, available) VALUES ?', [
          now.map((n, i) => [regatta.id, i, n.title, n.url, n.races, n.description, n.available]),
        ])
      }
    }
    if (page.status === 'changed') {
      await conn.query(
        "UPDATE techscore_sync SET pages = JSON_SET(COALESCE(pages, JSON_OBJECT()), '$.notices', CAST(? AS JSON)) WHERE source_key = ?",
        [JSON.stringify(page.validators), key],
      )
    } else if (page.status === 'missing') {
      await conn.query("UPDATE techscore_sync SET pages = JSON_REMOVE(pages, '$.notices') WHERE source_key = ?", [key])
    }
    await conn.commit()
  }
  if (same) return null
  const gone = now.filter((n) => !n.available).length
  return `${now.length} notices${gone ? ` (${gone} no longer on techscore)` : ''}`
}
