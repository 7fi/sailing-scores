/** One regatta the sync is looking at, and the steps every kind of regatta shares: saving what was checked, and storing. */
import type mysql from 'mysql2/promise'
import type { ListedRegatta, Validators } from './techscore'
import type { WriteResult } from './write'

/** What techscore_sync has on a regatta. */
export interface State {
  listed_status: string | null
  pages: Record<string, Validators> | null
  checked_at: Date
  synced_at: Date | null
}

export type Outcome = 'added' | 'updated' | 'unchanged' | 'skipped'

export interface Job {
  conn: mysql.Connection
  /** "f26/oberg" */
  key: string
  /** As a season page or the schedule lists it; null for one asked for by key. */
  listed: ListedRegatta | null
  /** Why it's being looked at: 'live', 'status', 'requested', … */
  why: string
  prior: State | undefined
  today: string
  dryRun: boolean
  log: (line: string) => void
  /** Teams added so far, to download burgees for. */
  burgees: { id: number; code: string }[]
}

/** Save that the regatta was checked, with the validators of its pages. `synced` if it was also stored. */
export async function record(job: Job, pages: Record<string, Validators>, outcome: Outcome, note: string | null, synced: boolean): Promise<Outcome> {
  if (job.dryRun) return outcome
  await job.conn.query(
    // UTC, as the app reads DATETIMEs, whatever the server's time zone.
    `INSERT INTO techscore_sync (source_key, listed_status, pages, checked_at, synced_at, note)
     VALUES (?, ?, ?, UTC_TIMESTAMP(), IF(?, UTC_TIMESTAMP(), NULL), ?)
     ON DUPLICATE KEY UPDATE listed_status = VALUES(listed_status), pages = VALUES(pages), checked_at = UTC_TIMESTAMP(),
       synced_at = IF(?, UTC_TIMESTAMP(), synced_at), note = VALUES(note)`,
    [job.key, job.listed?.status ?? job.prior?.listed_status ?? null, JSON.stringify(pages), synced, note, synced],
  )
  return outcome
}

/** Write a regatta in one transaction, which also saves that it was, and log it. */
export async function store(job: Job, pages: Record<string, Validators>, status: string, summary: string, write: () => Promise<WriteResult>): Promise<Outcome> {
  const { conn, key, why, log } = job
  if (job.dryRun) {
    log(`${key} [${why}]: would store ${status}, ${summary}`)
    return 'updated'
  }
  await conn.beginTransaction()
  const result = await write()
  const outcome = result.created ? 'added' : 'updated'
  await record(job, pages, outcome, null, true)
  await conn.commit()
  for (const t of result.newTeams) if (t.code) job.burgees.push({ id: t.id, code: t.code })
  const extras = [
    result.newTeams.length && `${result.newTeams.length} new teams`,
    result.newSailors && `${result.newSailors} new sailors`,
    result.rotation?.unmatched && `${result.rotation.unmatched} rotation rows match no team`,
  ].filter(Boolean)
  log(`${key} [${why}]: ${outcome} as ${status}, ${summary}${extras.length ? `; ${extras.join(', ')}` : ''}`)
  return outcome
}
