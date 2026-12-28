/**
 * Bring the database up to date with techscore (scores.collegesailing.org).
 *
 *   npm run db:sync                          check the current season(s) and the upcoming schedule
 *   npm run db:sync -- --season f25          check other seasons instead (repeatable)
 *   npm run db:sync -- --all                 check every regatta in those seasons, not just recent ones
 *   npm run db:sync -- --team-racing         only look at team racing regattas, say to add them to seasons stored without
 *   npm run db:sync -- --one-division        likewise, only singlehanded and one-division regattas
 *   npm run db:sync -- --regatta f26/oberg   fetch and store these regattas in full, whatever changed (repeatable)
 *   npm run db:sync -- --dry-run             fetch and score, write nothing
 *   npm run db:sync -- --rotations           only fetch rotations, for every stored regatta missing one (or --season f25)
 *   npm run db:sync -- --schedule            only read ICSA's and the conferences' schedules, now (also with --dry-run)
 *   npm run db:sync -- --schedule --force    likewise, and believe a sheet that has lost most of its regattas
 *
 * Each run reads the season pages and techscore's upcoming schedule, then picks the regattas
 * worth a look: new ones, ones whose status changed, ones sailing about now, and (hourly) the
 * last two weeks'. Their pages are fetched with the validators saved last time, so an unchanged
 * page costs a 304. Up to 32 regattas are fetched at once, and stored one at a time in the order
 * listed. A changed regatta is rewritten and rescored in one transaction, which also saves its new
 * validators. Regattas created on this site (no source_key) are never touched.
 *
 * A regatta's rotation is posted before racing, often that morning. It's stored as soon as it's up,
 * with the teams it lists, and again whenever it changes. So are the documents on its notice board, as
 * links to techscore's copies.
 *
 * The wind on the days of regattas that just finished is stored too, from Open-Meteo (server/db/wind/).
 *
 * Fleet and team racing regattas are listed together but have different pages: fleet racing is read in
 * fetchRegatta.ts, team racing in fetchTeamRegatta.ts.
 *
 * Every six hours a run ends with reading the season's schedule from ICSA's and the conferences' spreadsheets
 * (../schedule), whatever became of the results. Nothing that goes wrong there counts as a failed run. A regatta
 * the schedule had first becomes techscore's own once techscore lists it.
 *
 * Meant to run every few minutes from a timer (see the README); a run that finds nothing to do
 * makes a handful of requests and prints one line. Exits non-zero if any regatta failed.
 */
import 'dotenv/config'
import mysql from 'mysql2/promise'
import { todayIn } from '../../../shared/utils/weekend'
import { dbConfigFromEnv, describeDb, poolOptions } from '../config'
import { FLEET_SCORINGS, SINGLEHANDED_SCORING } from '../import/build'
import { fetchBurgees } from '../import/burgees'
import { readSchedule, scheduleIsDue } from '../schedule/run'
import { findPosted } from '../schedule/takeOver'
import { batch, list, together, type Statement } from '../statements'
import { windOfNewRegattas } from '../wind/store'
import { backfillRotations } from './backfillRotations'
import { fetchRegatta } from './fetchRegatta'
import { lookStatement, store, type Job, type Look, type Outcome, type State, type Why } from './job'
import type { StoredNotice } from './notices'
import { inOrder } from './parallel'
import { TEAM_SCORING } from './teamPages'
import { PARALLEL, addDays, currentSeasons, getPage, parseSeasonPage, parseUpcoming, requestCount, type ListedRegatta } from './techscore'

const args = process.argv.slice(2)
const many = (flag: string) => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]!] : []))
const DRY_RUN = args.includes('--dry-run')
const ALL = args.includes('--all')
/** The kinds of regatta to look at, by techscore's scoring. */
const SCORINGS = args.includes('--team-racing')
  ? new Set([TEAM_SCORING])
  : args.includes('--one-division')
    ? new Set(['1 Division', SINGLEHANDED_SCORING])
    : new Set([...FLEET_SCORINGS, TEAM_SCORING])
const REQUESTED = new Set(many('--regatta').map((k) => k.replace(/^\/|\/$/g, '')))
const TODAY = todayIn(process.env.NUXT_TIMEZONE || 'America/New_York')
const SEASONS = many('--season').length ? many('--season') : currentSeasons(TODAY)

/** How often to look again at a regatta that isn't sailing now. */
const RECENT_DAYS = 14
const RECENT_EVERY_MINUTES = 60
const QUIET_EVERY_MINUTES = 6 * 60

const log = (line: string) => console.log(line)
const SCHEDULE = { today: TODAY, dryRun: DRY_RUN, force: args.includes('--force'), log }
const minutesSince = (d: Date | undefined) => (d ? (Date.now() - d.getTime()) / 60_000 : Infinity)

/** Why a listed regatta should be looked at on this run, or null to leave it. */
function reason(r: ListedRegatta, s: State | undefined): Why | null {
  if (REQUESTED.has(r.key)) return 'requested'
  if (!SCORINGS.has(r.scoring)) return null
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

/** The regattas with these techscore keys that this site has, with their notices. */
async function storedRegattas(conn: mysql.Connection, keys: string[]) {
  const stored = new Map<string, NonNullable<Job['stored']>>()
  if (!keys.length) return stored
  const [regattas, notices] = (await together(conn)([
    ['SELECT id, source_key FROM regattas WHERE source_key IN (?)', [keys]],
    [
      `SELECT r.source_key, n.title, n.url, n.races, n.description, n.available
         FROM regatta_notices n JOIN regattas r ON r.id = n.regatta_id
        WHERE r.source_key IN (?) ORDER BY n.regatta_id, n.position`,
      [keys],
    ],
  ])) as [{ id: number; source_key: string }[], (StoredNotice & { source_key: string })[]]
  for (const r of regattas) stored.set(r.source_key, { id: r.id, notices: [] })
  for (const { source_key, title, url, races, description, available } of notices) {
    stored.get(source_key)!.notices.push({ title, url, races, description, available: !!available })
  }
  return stored
}

/**
 * The regattas that were here from the season's schedule before techscore listed them, by techscore's key. Without them (if the
 * matching fails, say), techscore's are stored as new ones, and the next reading of the schedule puts the two together.
 */
async function scheduledRegattas(conn: mysql.Connection, todo: Pick<Job, 'key'>[], listed: Map<string, ListedRegatta>, isNew: (key: string) => boolean) {
  const keys = new Set(todo.map((t) => t.key).filter(isNew))
  if (!keys.size) return new Map<string, NonNullable<Job['scheduled']>>()
  try {
    return await findPosted(batch(conn), [...listed.values()], (key) => keys.has(key))
  } catch (err) {
    log(`schedule: couldn't look for techscore's new regattas on it: ${err instanceof Error ? err.message.slice(0, 300) : err}`)
    return new Map<string, NonNullable<Job['scheduled']>>()
  }
}

/** Every regatta on the season pages and techscore's upcoming schedule, by key. */
async function listRegattas(): Promise<Map<string, ListedRegatta>> {
  const [home, ...seasons] = await Promise.all([many('--season').length ? null : getPage(''), ...SEASONS.map((season) => getPage(`${season}/`))])
  const listed = new Map<string, ListedRegatta>()
  for (const page of seasons) if (page.status === 'changed') for (const r of parseSeasonPage(page.html)) listed.set(r.key, r)
  if (home?.status === 'changed') for (const r of parseUpcoming(home.html)) if (!listed.has(r.key)) listed.set(r.key, r)
  return listed
}

/** One sync at a time per database, even from two machines. */
const LOCK: Statement = ["SELECT GET_LOCK('techscore_sync', 0) AS got"]
const BUSY = 'Another sync is running against this database; nothing to do.'

async function main() {
  const db = dbConfigFromEnv()
  const started = Date.now()
  const rotationsOnly = args.includes('--rotations')
  const scheduleOnly = args.includes('--schedule')
  // Connecting takes several round trips, enough to read what techscore lists in the meantime.
  const listing = rotationsOnly || scheduleOnly ? null : listRegattas()
  listing?.catch(() => {}) // Reported below, once connected.
  const conn = await mysql.createConnection({ ...poolOptions(db), multipleStatements: true })
  try {
    if (!listing) {
      const [[lock]] = await conn.query<mysql.RowDataPacket[]>(...LOCK)
      if (!lock?.got) return log(BUSY)
      if (scheduleOnly) return void (await readSchedule(conn, SCHEDULE))
      const failed = await backfillRotations(conn, { seasons: many('--season'), dryRun: DRY_RUN, log })
      if (failed) process.exitCode = 1
      return
    }

    const listedRegattas = await listing
    const unfinished: Statement = [
      "SELECT EXISTS(SELECT 1 FROM regattas WHERE source_key IS NOT NULL AND status = 'in_progress' AND end_date < ?) AS any_left",
      [addDays(TODAY, -1)],
    ]
    const [[lock], states, [old]] = (await together(conn)([
      LOCK,
      ['SELECT * FROM techscore_sync WHERE source_key IN (?)', [list([...listedRegattas.keys(), ...REQUESTED])]],
      unfinished,
    ])) as [{ got: number }[], (State & { source_key: string })[], { any_left: number }[]]
    if (!lock?.got) return log(BUSY)
    const state = new Map<string, State>(states.map((s) => [s.source_key, s]))

    const todo: Pick<Job, 'key' | 'listed' | 'why'>[] = []
    for (const r of listedRegattas.values()) {
      const why = reason(r, state.get(r.key))
      if (why) todo.push({ key: r.key, listed: r, why })
    }
    for (const key of REQUESTED) if (!listedRegattas.has(key)) todo.push({ key, listed: null, why: 'requested' })
    const stored = await storedRegattas(conn, todo.map((t) => t.key))
    const scheduled = await scheduledRegattas(conn, todo, listedRegattas, (key) => !stored.has(key))
    const jobs: Job[] = todo.map((t) => ({ ...t, prior: state.get(t.key), stored: stored.get(t.key), scheduled: scheduled.get(t.key), today: TODAY }))

    // ---------------------------------------------------------- each regatta: fetched many at once, stored in turn
    const counts: Record<Outcome | 'failed', number> = { added: 0, updated: 0, unchanged: 0, skipped: 0, failed: 0 }
    const burgees: { id: number; code: string }[] = []
    const looks: Look[] = []
    const saveLooks = async () => {
      if (looks.length && !DRY_RUN) await conn.query(...lookStatement(looks))
      looks.length = 0
    }
    for await (const [job, fetched] of inOrder(jobs, PARALLEL, fetchRegatta)) {
      try {
        if (fetched.status === 'rejected') throw fetched.reason
        const outcome = await store({ conn, dryRun: DRY_RUN, log, looks, burgees }, job, fetched.value)
        if (fetched.value.noticesError) throw fetched.value.noticesError
        counts[outcome]++
      } catch (err) {
        await conn.rollback().catch(() => {})
        counts.failed++
        console.error(`${job.key}: failed: ${err instanceof Error ? err.message.slice(0, 300) : err}`)
      }
      if (looks.length >= 100) await saveLooks()
    }
    await saveLooks()

    // A regatta techscore never marks finished stops counting as in progress a day after its last day.
    // (One stored on this run already has: see regattaStatus.)
    if (old?.any_left && !DRY_RUN) {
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

    if (!DRY_RUN) await windOfNewRegattas(conn, TODAY, log)

    const seconds = ((Date.now() - started) / 1000).toFixed(1)
    const breakdown = (Object.entries(counts) as [string, number][]).filter(([, n]) => n).map(([what, n]) => `${n} ${what}`)
    log(
      `${DRY_RUN ? '[dry run] ' : ''}${SEASONS.join(', ')}: ${listedRegattas.size} listed, checked ${todo.length}` +
        (breakdown.length ? ` (${breakdown.join(', ')})` : '') +
        ` · ${requestCount} requests · ${seconds} s · ${describeDb(db)}`,
    )
    if (counts.failed) process.exitCode = 1

    // A run for particular regattas or seasons is about those.
    if (!REQUESTED.size && !many('--season').length && (await scheduleIsDue(conn))) {
      await readSchedule(conn, SCHEDULE).catch((err) => log(`schedule: not read: ${err instanceof Error ? err.message.slice(0, 300) : err}`))
    }
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message.slice(0, 500)}` : err)
  process.exit(1)
})
