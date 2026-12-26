/** Keep a stored regatta's notices (regatta_notices) the same as its notice board on techscore. */
import type { Statement } from '../statements'
import { parseNoticesPage, type Notice } from './noticesPage'
import { fileExists, getPage, type Validators } from './techscore'

export type StoredNotice = Notice & { available: boolean }

export interface FetchedNotices {
  notices: StoredNotice[]
  /** Whether `notices` differ from the ones stored. */
  changed: boolean
  /** The board's new validators, if it was fetched again. */
  validators?: Validators
  /** Whether techscore has no board for the regatta. */
  missing: boolean
}

/**
 * Fetch the board if it changed since `validators`, and compare it with the notices stored. Techscore can
 * list files it doesn't have, so each file is looked up when the board changes, and again while any is
 * missing. `recheck` looks them all up whatever changed.
 */
export async function fetchNotices(
  key: string,
  stored: StoredNotice[],
  { validators, recheck }: { validators: Validators | undefined; recheck: boolean },
): Promise<FetchedNotices> {
  const page = await getPage(`${key}/notices/`, validators)
  const missing = page.status === 'missing'
  if (page.status === 'unchanged' && !recheck && stored.every((n) => n.available)) return { notices: stored, changed: false, missing }
  const listed = page.status === 'changed' ? parseNoticesPage(page.html, key) : page.status === 'unchanged' ? stored : []
  const notices = await Promise.all(
    listed.map(async ({ title, url, races, description }) => ({ title, url, races, description, available: await fileExists(url) })),
  )
  return {
    notices,
    changed: JSON.stringify(notices) !== JSON.stringify(stored),
    ...(page.status === 'changed' ? { validators: page.validators } : {}),
    missing,
  }
}

/** Replace a regatta's notices. */
export function noticeStatements(regattaId: number, notices: StoredNotice[]): Statement[] {
  const clear: Statement = ['DELETE FROM regatta_notices WHERE regatta_id = ?', [regattaId]]
  if (!notices.length) return [clear]
  return [
    clear,
    [
      'INSERT INTO regatta_notices (regatta_id, position, title, url, races, description, available) VALUES ?',
      [notices.map((n, i) => [regattaId, i, n.title, n.url, n.races, n.description, n.available])],
    ],
  ]
}

/** "3 notices (1 no longer on techscore)", for the log. */
export function describeNotices(notices: StoredNotice[]): string {
  const gone = notices.filter((n) => !n.available).length
  return `${notices.length} notices${gone ? ` (${gone} no longer on techscore)` : ''}`
}
