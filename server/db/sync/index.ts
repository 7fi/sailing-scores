/**
 * Bring the database up to date with techscore (scores.collegesailing.org).
 *
 *   npm run db:sync                          check the current season(s) and the upcoming schedule
 *   npm run db:sync -- --season f25          check other seasons instead (repeatable)
 *   npm run db:sync -- --all                 check every fleet regatta in those seasons, not just recent ones
 *   npm run db:sync -- --regatta f26/oberg   fetch and store these regattas in full, whatever changed (repeatable)
 *   npm run db:sync -- --dry-run             fetch and score, write nothing
 *   npm run db:sync -- --rotations           only fetch rotations, for every stored regatta missing one (or --season f25)
 *
 * Each run reads the season pages and techscore's upcoming schedule, then picks the regattas
 * worth a look: new ones, ones whose status changed, ones sailing about now, and (hourly) the
 * last two weeks'. Their pages are fetched with the validators saved last time, so an unchanged
 * page costs a 304. A changed regatta is rewritten and rescored in one transaction, which also
 * saves its new validators. Regattas created on this site (no source_key) are never touched.
 *
 * A regatta's rotation is posted before racing, often that morning. It's stored as soon as it's up,
 * with the teams it lists, and again whenever it changes. So are the documents on its notice board, as
 * links to techscore's copies.
 *
 * Meant to run every few minutes from a timer (see the README); a run that finds nothing to do
 * makes a handful of requests and prints one line. Exits non-zero if any regatta failed.
 */
import 'dotenv/config'
import mysql from 'mysql2/promise'
import { todayIn } from '../../../shared/utils/weekend'
import { dbConfigFromEnv, describeDb, poolOptions } from '../config'
import { FLEET_SCORINGS, buildRegatta } from '../import/build'
import { fetchBurgees } from '../import/burgees'
import { parseDetails, parseFullScores } from '../import/fullScores'
import { parseSailorsPage } from '../import/sailorsPage'
import {
  addDays,
  currentSeasons,
  getPage,
  parseSeasonPage,
  parseUpcoming,
  regattaStatus,
  requestCount,
  type ListedRegatta,
  type Page,
  type Validators,
} from './techscore'
import { backfillRotations } from './backfillRotations'
import { parseRotationsPage, type RotationsPage } from './rotationsPage'
import { syncNotices } from './syncNotices'
import { writeRegatta, type SyncedRegatta } from './write'
import { writeRotation } from './writeRotation'

const args = process.argv.slice(2)
const many = (flag: string) => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]!] : []))
const DRY_RUN = args.includes('--dry-run')
const ALL = args.includes('--all')
const REQUESTED = new Set(many('--regatta').map((k) => k.replace(/^\/|\/$/g, '')))
const TODAY = todayIn(process.env.NUXT_TIMEZONE || 'America/New_York')
const SEASONS = many('--season').length ? many('--season') : currentSeasons(TODAY)

/** How often to look again at a regatta that isn't sailing now. */
const RECENT_DAYS = 14
const RECENT_EVERY_MINUTES = 60
const QUIET_EVERY_MINUTES = 6 * 60

interface State {
  listed_status: string | null
  pages: Record<string, Validators> | null
  checked_at: Date
  synced_at: Date | null
}

type Outcome = 'added' | 'updated' | 'unchanged' | 'skipped'

const log = (line: string) => console.log(line)
const minutesSince = (d: Date | undefined) => (d ? (Date.now() - d.getTime()) / 60_000 : Infinity)

/** Why a listed regatta should be looked at on this run, or null to leave it. */
function reason(r: ListedRegatta, s: State | undefined): string | null {
  if (REQUESTED.has(r.key)) return 'requested'
  if (!FLEET_SCORINGS.has(r.scoring)) return null
  if (ALL) return 'all'
  if (r.status == null) {
    // On the upcoming schedule: details change rarely, but the rotation goes up just before racing.
    if (r.start <= addDays(TODAY, 1)) return 'live'
    return !s || minutesSince(s.checked_at) > QUIET_EVERY_MINUTES ? 'upcoming' : null
  }
  if (!s?.synced_at) return !s || minutesSince(s.checked_at) > QUIET_EVERY_MINUTES ? 'new' : null
  if (s.listed_status !== r.status) return 'status'
  if (r.start >= addDays(TODAY, -3) && r.start <= addDays(TODAY, 1)) return 'live'
  if (r.start >= addDays(TODAY, -RECENT_DAYS) && minutesSince(s.checked_at) > RECENT_EVERY_MINUTES) return 'recent'
  return null
}

async function main() {
  const db = dbConfigFromEnv()
  const conn = await mysql.createConnection(poolOptions(db))
  const started = Date.now()
  try {
    // One sync at a time per database, even from two machines.
    const [[lock]] = await conn.query<mysql.RowDataPacket[]>("SELECT GET_LOCK('techscore_sync', 0) AS got")
    if (!lock?.got) {
      log('Another sync is running against this database; nothing to do.')
      return
    }

    if (args.includes('--rotations')) {
      const failed = await backfillRotations(conn, { seasons: many('--season'), dryRun: DRY_RUN, log })
      if (failed) process.exitCode = 1
      return
    }

    const state = new Map<string, State>()
    for (const s of (await conn.query<mysql.RowDataPacket[]>('SELECT * FROM techscore_sync'))[0]) state.set(s.source_key, s as unknown as State)

    // ---------------------------------------------------------- what techscore lists
    const listedRegattas = new Map<string, ListedRegatta>()
    for (const season of SEASONS) {
      const page = await getPage(`${season}/`)
      if (page.status !== 'changed') continue
      for (const r of parseSeasonPage(page.html)) listedRegattas.set(r.key, r)
    }
    if (!many('--season').length) {
      const home = await getPage('')
      if (home.status === 'changed') for (const r of parseUpcoming(home.html)) if (!listedRegattas.has(r.key)) listedRegattas.set(r.key, r)
    }

    const todo: { key: string; listed: ListedRegatta | null; why: string }[] = []
    for (const r of listedRegattas.values()) {
      const why = reason(r, state.get(r.key))
      if (why) todo.push({ key: r.key, listed: r, why })
    }
    for (const key of REQUESTED) if (!listedRegattas.has(key)) todo.push({ key, listed: null, why: 'requested' })

    // ---------------------------------------------------------- each regatta
    const counts: Record<Outcome | 'failed', number> = { added: 0, updated: 0, unchanged: 0, skipped: 0, failed: 0 }
    const burgees: { id: number; code: string }[] = []
    for (const item of todo) {
      try {
        const outcome = await syncRegatta(conn, item.key, item.listed, item.why, state.get(item.key), burgees)
        const notices = outcome === 'skipped' ? null : await syncNotices(conn, item.key, {
          validators: item.why === 'requested' ? undefined : state.get(item.key)?.pages?.notices,
          recheck: item.why === 'requested' || item.why === 'all',
          dryRun: DRY_RUN,
        })
        if (notices) log(`${item.key} [${item.why}]: ${DRY_RUN ? 'would store ' : ''}${notices}`)
        counts[notices && outcome === 'unchanged' ? 'updated' : outcome]++
      } catch (err) {
        await conn.rollback().catch(() => {})
        counts.failed++
        console.error(`${item.key}: failed: ${err instanceof Error ? err.message.slice(0, 300) : err}`)
      }
    }

    // A regatta techscore never marks finished stops counting as in progress a day after its last day.
    if (!DRY_RUN) {
      await conn.query(
        `UPDATE regattas SET status = 'final', finalized_at = COALESCE(finalized_at, CONCAT(end_date, ' 23:00:00'))
          WHERE source_key IS NOT NULL AND status = 'in_progress' AND end_date < ?`,
        [addDays(TODAY, -1)],
      )
    }

    if (burgees.length && !DRY_RUN) {
      const images = await fetchBurgees(burgees.map((b) => b.code))
      const values = burgees.flatMap((b) => (images.has(b.code) ? [[b.id, images.get(b.code)!]] : []))
      if (values.length) await conn.query('INSERT IGNORE INTO burgees (team_id, image) VALUES ?', [values])
    }

    const seconds = ((Date.now() - started) / 1000).toFixed(1)
    const breakdown = (Object.entries(counts) as [string, number][]).filter(([, n]) => n).map(([what, n]) => `${n} ${what}`)
    log(
      `${DRY_RUN ? '[dry run] ' : ''}${SEASONS.join(', ')}: ${listedRegattas.size} listed, checked ${todo.length}` +
        (breakdown.length ? ` (${breakdown.join(', ')})` : '') +
        ` · ${requestCount} requests · ${seconds} s · ${describeDb(db)}`,
    )
    if (counts.failed) process.exitCode = 1
  } finally {
    await conn.end()
  }
}

async function syncRegatta(
  conn: mysql.Connection,
  key: string,
  listed: ListedRegatta | null,
  why: string,
  prior: State | undefined,
  burgees: { id: number; code: string }[],
): Promise<Outcome> {
  const [season, slug] = key.split('/') as [string, string]
  // A requested regatta or a changed status is fetched in full, whatever the validators say.
  const old = why === 'requested' || why === 'status' ? {} : (prior?.pages ?? {})
  const pages: Record<string, Validators> = { ...(prior?.pages ?? {}) }
  const record = async (outcome: Outcome, note: string | null, synced: boolean) => {
    if (DRY_RUN) return outcome
    await conn.query(
      // UTC, as the app reads DATETIMEs, whatever the server's time zone.
      `INSERT INTO techscore_sync (source_key, listed_status, pages, checked_at, synced_at, note)
       VALUES (?, ?, ?, UTC_TIMESTAMP(), IF(?, UTC_TIMESTAMP(), NULL), ?)
       ON DUPLICATE KEY UPDATE listed_status = VALUES(listed_status), pages = VALUES(pages), checked_at = UTC_TIMESTAMP(),
         synced_at = IF(?, UTC_TIMESTAMP(), synced_at), note = VALUES(note)`,
      [key, listed?.status ?? prior?.listed_status ?? null, JSON.stringify(pages), synced, note, synced],
    )
    return outcome
  }
  const keep = (name: string, page: Page) => {
    if (page.status === 'changed') pages[name] = page.validators
  }

  /** The posted rotation, or null if there's none; undefined if it's as it was last time. */
  const rotationPage = async (validators?: Validators): Promise<RotationsPage | null | undefined> => {
    const page = await getPage(`${key}/rotations/`, validators)
    if (page.status === 'unchanged') return undefined
    if (page.status === 'missing') {
      const had = !!pages.rotations
      delete pages.rotations
      return had || !validators ? null : undefined
    }
    keep('rotations', page)
    return parseRotationsPage(page.html)
  }

  // ---------------------------------------------------------- scores and RP
  let scores = await getPage(`${key}/full-scores/`, old['full-scores'])
  let sailors: Page | null = null
  if (scores.status === 'unchanged') {
    sailors = await getPage(`${key}/sailors/`, old.sailors)
    if (sailors.status === 'unchanged') {
      const rotation = await rotationPage(old.rotations ?? {})
      if (rotation === undefined) return record('unchanged', null, false)
      return writeRotationOnly(conn, key, why, rotation, record)
    }
    scores = await getPage(`${key}/full-scores/`)
  }
  const page = scores.status === 'changed' ? parseFullScores(scores.html) : null

  if (!page || !page.entries.length || !page.start) {
    // No scores yet: store the details of a regatta still to come, so it shows on the schedule.
    let main = await getPage(`${key}/`, old.details)
    if (main.status === 'missing') return record('skipped', 'not on techscore', false)
    const rotation = await rotationPage(old.rotations ?? {})
    if (main.status === 'unchanged') {
      if (rotation === undefined) return record('unchanged', null, false)
      main = await getPage(`${key}/`)
      if (main.status !== 'changed') return record('skipped', 'not on techscore', false)
    }
    keep('details', main)
    const details = parseDetails(main.html)
    if (!details) return record('skipped', 'no details on the page', false)
    if ((details.end ?? details.start!) < TODAY) return record('skipped', 'no scores', false)
    if (!FLEET_SCORINGS.has(details.scoring)) return record('skipped', `not fleet racing (${details.scoring})`, false)
    return write(conn, { key, season, slug, details, status: 'scheduled', scores: null, rotation }, why, record, burgees)
  }

  keep('full-scores', scores)
  if (!FLEET_SCORINGS.has(page.scoring)) return record('skipped', `not fleet racing (${page.scoring})`, false)
  if (!sailors || sailors.status !== 'changed') sailors = await getPage(`${key}/sailors/`)
  keep('sailors', sailors)
  const schools = new Map(page.entries.map((e) => [e.teamLink, e.school]))
  const rp = parseSailorsPage(sailors.status === 'changed' ? sailors.html : '', (link) => schools.get(link))
  const built = buildRegatta(page, slug, rp.lines)
  const status = regattaStatus(listed?.status ?? null, page.end ?? page.start, TODAY)
  return write(conn, { key, season, slug, details: page, status, scores: { page, built, rp }, rotation: await rotationPage() }, why, record, burgees)
}

async function write(
  conn: mysql.Connection,
  r: SyncedRegatta,
  why: string,
  record: (outcome: Outcome, note: string | null, synced: boolean) => Promise<Outcome>,
  burgees: { id: number; code: string }[],
): Promise<Outcome> {
  const b = r.scores?.built
  const summary = b
    ? `${b.entries.length} entries, ${b.races.length} races, ${b.rp.length} RP lines` +
      (b.comparison.every((c) => c.samePlace && c.sameTotal) ? '' : ' (standings differ from techscore)') +
      (b.unknownCodes.length ? ` (scored as DSQ: ${[...new Set(b.unknownCodes)].join(', ')})` : '')
    : 'no scores yet'
  const boats = r.rotation ? `, rotation for ${r.rotation.rows.length} boats` : ''
  if (DRY_RUN) {
    log(`${r.key} [${why}]: would store ${r.status}, ${summary}${boats}`)
    return 'updated'
  }
  await conn.beginTransaction()
  const result = await writeRegatta(conn, r)
  await record(result.created ? 'added' : 'updated', null, true)
  await conn.commit()
  for (const t of result.newTeams) if (t.code) burgees.push({ id: t.id, code: t.code })
  const extras = [result.newTeams.length && `${result.newTeams.length} new teams`, result.newSailors && `${result.newSailors} new sailors`, result.rotation?.unmatched && `${result.rotation.unmatched} rotation rows match no team`].filter(Boolean)
  log(`${r.key} [${why}]: ${result.created ? 'added' : 'updated'} as ${r.status}, ${summary}${boats}${extras.length ? `; ${extras.join(', ')}` : ''}`)
  return result.created ? 'added' : 'updated'
}

/** Store a rotation posted or changed after the scores and RP last did. */
async function writeRotationOnly(
  conn: mysql.Connection,
  key: string,
  why: string,
  rotation: RotationsPage | null,
  record: (outcome: Outcome, note: string | null, synced: boolean) => Promise<Outcome>,
): Promise<Outcome> {
  const [[regatta]] = await conn.query<mysql.RowDataPacket[]>('SELECT id FROM regattas WHERE source_key = ?', [key])
  if (!regatta) return record('unchanged', null, false)
  const summary = rotation ? `rotation for ${rotation.rows.length} boats` : 'no rotation'
  if (DRY_RUN) {
    log(`${key} [${why}]: would store ${summary}`)
    return 'updated'
  }
  await conn.beginTransaction()
  const { unmatched } = await writeRotation(conn, regatta.id, rotation)
  await record('updated', null, false)
  await conn.commit()
  log(`${key} [${why}]: ${summary}${unmatched ? `; ${unmatched} rotation rows match no team` : ''}`)
  return 'updated'
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message.slice(0, 500)}` : err)
  process.exit(1)
})
