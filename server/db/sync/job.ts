/** One regatta the sync is looking at: what's fetched of it, and storing that, for every kind of regatta. */
import type mysql from 'mysql2/promise'
import { takeOver } from '../schedule/takeOver'
import { batch, type Batch, type Statement } from '../statements'
import { describeNotices, noticeStatements, type FetchedNotices, type StoredNotice } from './notices'
import type { RotationsPage } from './rotationsPage'
import type { ListedRegatta, Validators } from './techscore'
import type { WriteResult } from './write'
import { writeRotation } from './writeRotation'

/** What techscore_sync has on a regatta. */
export interface State {
  listed_status: string | null
  pages: Record<string, Validators> | null
  checked_at: Date
  synced_at: Date | null
}

export type Outcome = 'added' | 'updated' | 'unchanged' | 'skipped'

/** Why a regatta is being looked at. */
export type Why = 'requested' | 'all' | 'live' | 'upcoming' | 'new' | 'status' | 'recent'

export interface Job {
  /** "f26/oberg" */
  key: string
  /** As a season page or the schedule lists it; null for one asked for by key. */
  listed: ListedRegatta | null
  why: Why
  prior: State | undefined
  /** The regatta as this site has it already, if it does. */
  stored: { id: number; notices: StoredNotice[] } | undefined
  /** The regatta the season's schedule had for it, which becomes techscore's. */
  scheduled?: { id: number; name: string }
  today: string
}

/** What there is to store of a regatta, with the validators of its pages to save with it. */
export type Change = { pages: Record<string, Validators> } & (
  | { what: 'unchanged' }
  | { what: 'skipped'; note: string }
  /** Only the rotation was posted, changed or (null) taken down. */
  | { what: 'rotation'; rotation: RotationsPage | null }
  /** `write` stores it, inside a transaction. It can leave its last writes waiting in `db`. */
  | { what: 'regatta'; status: string; summary: string; write: (db: Batch) => Promise<WriteResult> }
)

export type Fetched = Change & {
  /** The notice board, or null if there's nothing to change. */
  notices: FetchedNotices | null
  /** Why the notice board couldn't be read. The rest is stored all the same. */
  noticesError?: unknown
}

/** One look at a regatta on techscore, for techscore_sync. */
export interface Look {
  key: string
  status: string | null
  pages: Record<string, Validators>
  /** Whether the regatta was stored. */
  synced: boolean
  note: string | null
}

/** Save when regattas were looked at and what was seen. In UTC, as the app reads DATETIMEs, whatever the server's time zone. */
export const lookStatement = (looks: Look[]): Statement => [
  `INSERT INTO techscore_sync (source_key, listed_status, pages, checked_at, synced_at, note)
   VALUES ${looks.map(() => '(?, ?, ?, UTC_TIMESTAMP(), IF(?, UTC_TIMESTAMP(), NULL), ?)').join(', ')} AS new
   ON DUPLICATE KEY UPDATE listed_status = new.listed_status, pages = new.pages, checked_at = new.checked_at,
     synced_at = COALESCE(new.synced_at, techscore_sync.synced_at), note = new.note`,
  looks.flatMap((l) => [l.key, l.status, JSON.stringify(l.pages), l.synced, l.note]),
]

export interface Store {
  /** With `multipleStatements`. */
  conn: mysql.Connection
  dryRun: boolean
  log: (line: string) => void
  /** Looks that found nothing to store, for the caller to save together. */
  looks: Look[]
  /** Teams added so far, to download burgees for. */
  burgees: { id: number; code: string }[]
}

/** Store what was fetched of a regatta in one transaction, which also saves that it was, and log it. */
export async function store({ conn, dryRun, log, looks, burgees }: Store, job: Job, got: Fetched): Promise<Outcome> {
  const say = (line: string) => log(`${job.key} [${job.why}]: ${line}`)
  const look: Look = {
    key: job.key,
    status: job.listed?.status ?? job.prior?.listed_status ?? null,
    pages: got.pages,
    synced: got.what === 'regatta',
    note: got.what === 'skipped' ? got.note : null,
  }
  if (got.what === 'skipped' || (got.what === 'unchanged' && !got.notices)) {
    looks.push(look)
    return got.what
  }
  const notices = got.notices && describeNotices(got.notices.notices)
  const rotation = got.what === 'rotation' && (got.rotation ? `rotation for ${got.rotation.rows.length} boats` : 'no rotation')
  if (dryRun) {
    if (got.what === 'regatta') say(`would store ${got.status}, ${got.summary}${job.scheduled ? `, as ${job.scheduled.name} from the schedule` : ''}`)
    if (rotation) say(`would store ${rotation}`)
    if (notices) say(`would store ${notices}`)
    return 'updated'
  }

  const db = batch(conn)
  db.later(['START TRANSACTION'])
  const took = got.what === 'regatta' && !job.stored && !!job.scheduled && (await takeOver(db, job.scheduled.id, job.key))
  const result = got.what === 'regatta' ? await got.write(db) : null
  const unmatched = got.what === 'rotation' ? (await writeRotation(db, job.stored!.id, got.rotation)).unmatched : 0
  const regattaId = result?.regattaId ?? job.stored!.id
  await db.run([...(got.notices ? noticeStatements(regattaId, got.notices.notices) : []), lookStatement([look]), ['COMMIT']])

  if (took) say(`took over ${job.scheduled!.name}, which was here from the schedule`)
  const outcome = result?.created || took ? 'added' : 'updated'
  if (got.what === 'regatta' && result) {
    for (const t of result.newTeams) if (t.code) burgees.push({ id: t.id, code: t.code })
    const extras = [
      result.newTeams.length && `${result.newTeams.length} new teams`,
      result.newSailors && `${result.newSailors} new sailors`,
      result.rotation?.unmatched && `${result.rotation.unmatched} rotation rows match no team`,
    ].filter(Boolean)
    say(`${outcome} as ${got.status}, ${got.summary}${extras.length ? `; ${extras.join(', ')}` : ''}`)
  }
  if (rotation) say(`${rotation}${unmatched ? `; ${unmatched} rotation rows match no team` : ''}`)
  if (notices) say(notices)
  return outcome
}
