/**
 * Bring the database up to date with techscore (scores.collegesailing.org).
 *
 *   npm run db:sync                          check the current season(s) and the upcoming schedule
 *   npm run db:sync -- --season f25          check other seasons instead (repeatable)
 *   npm run db:sync -- --all                 check every regatta in those seasons, not just recent ones
 *   npm run db:sync -- --team-racing         only look at team racing regattas, say to add them to seasons stored without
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
 * Fleet and team racing regattas are listed together but have different pages: fleet racing is read and
 * scored here, team racing in syncTeamRegatta.ts.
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
import { record, store, type Job, type Outcome, type State } from './job'
import { parseRotationsPage, type RotationsPage } from './rotationsPage'
import { syncNotices } from './syncNotices'
import { syncTeamRegatta } from './syncTeamRegatta'
import { TEAM_SCORING } from './teamPages'
import { writeRegatta, type SyncedRegatta } from './write'
import { writeRotation } from './writeRotation'

const args = process.argv.slice(2)
const many = (flag: string) => args.flatMap((a, i) => (a === flag && args[i + 1] ? [args[i + 1]!] : []))
const DRY_RUN = args.includes('--dry-run')
const ALL = args.includes('--all')
const TEAM_ONLY = args.includes('--team-racing')
const REQUESTED = new Set(many('--regatta').map((k) => k.replace(/^\/|\/$/g, '')))
const TODAY = todayIn(process.env.NUXT_TIMEZONE || 'America/New_York')
const SEASONS = many('--season').length ? many('--season') : currentSeasons(TODAY)

/** How often to look again at a regatta that isn't sailing now. */
const RECENT_DAYS = 14
const RECENT_EVERY_MINUTES = 60
const QUIET_EVERY_MINUTES = 6 * 60

const log = (line: string) => console.log(line)
const minutesSince = (d: Date | undefined) => (d ? (Date.now() - d.getTime()) / 60_000 : Infinity)

/** Why a listed regatta should be looked at on this run, or null to leave it. */
function reason(r: ListedRegatta, s: State | undefined): string | null {
  if (REQUESTED.has(r.key)) return 'requested'
  if (r.scoring !== TEAM_SCORING && (TEAM_ONLY || !FLEET_SCORINGS.has(r.scoring))) return null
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
        const outcome = await syncRegatta({ conn, ...item, prior: state.get(item.key), today: TODAY, dryRun: DRY_RUN, log, burgees })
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

async function syncRegatta(job: Job): Promise<Outcome> {
  const { conn, key, listed, why, prior } = job
  const scoring = listed?.scoring ?? (await postedScoring(key))
  if (scoring === TEAM_SCORING) return syncTeamRegatta(job)

  const [season, slug] = key.split('/') as [string, string]
  // A requested regatta or a changed status is fetched in full, whatever the validators say.
  const old = why === 'requested' || why === 'status' ? {} : (prior?.pages ?? {})
  const pages: Record<string, Validators> = { ...(prior?.pages ?? {}) }
  const checked = (outcome: Outcome, note: string | null) => record(job, pages, outcome, note, false)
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
      if (rotation === undefined) return checked('unchanged', null)
      return writeRotationOnly(job, pages, rotation)
    }
    scores = await getPage(`${key}/full-scores/`)
  }
  const page = scores.status === 'changed' ? parseFullScores(scores.html) : null

  if (!page || !page.entries.length || !page.start) {
    // No scores yet: store the details of a regatta still to come, so it shows on the schedule.
    let main = await getPage(`${key}/`, old.details)
    if (main.status === 'missing') return checked('skipped', 'not on techscore')
    const rotation = await rotationPage(old.rotations ?? {})
    if (main.status === 'unchanged') {
      if (rotation === undefined) return checked('unchanged', null)
      main = await getPage(`${key}/`)
      if (main.status !== 'changed') return checked('skipped', 'not on techscore')
    }
    keep('details', main)
    const details = parseDetails(main.html)
    if (!details) return checked('skipped', 'no details on the page')
    if ((details.end ?? details.start!) < TODAY) return checked('skipped', 'no scores')
    if (!FLEET_SCORINGS.has(details.scoring)) return checked('skipped', `not fleet racing (${details.scoring})`)
    return write(job, pages, { key, season, slug, details, status: 'scheduled', scores: null, rotation })
  }

  keep('full-scores', scores)
  if (!FLEET_SCORINGS.has(page.scoring)) return checked('skipped', `not fleet racing (${page.scoring})`)
  if (!sailors || sailors.status !== 'changed') sailors = await getPage(`${key}/sailors/`)
  keep('sailors', sailors)
  const schools = new Map(page.entries.map((e) => [e.teamLink, e.school]))
  const rp = parseSailorsPage(sailors.status === 'changed' ? sailors.html : '', (link) => schools.get(link))
  const built = buildRegatta(page, slug, rp.lines)
  const status = regattaStatus(listed?.status ?? null, page.end ?? page.start, TODAY)
  return write(job, pages, { key, season, slug, details: page, status, scores: { page, built, rp }, rotation: await rotationPage() })
}

/** Store a fleet racing regatta. */
function write(job: Job, pages: Record<string, Validators>, r: SyncedRegatta): Promise<Outcome> {
  const b = r.scores?.built
  const summary = b
    ? `${b.entries.length} entries, ${b.races.length} races, ${b.rp.length} RP lines` +
      (b.comparison.every((c) => c.samePlace && c.sameTotal) ? '' : ' (standings differ from techscore)') +
      (b.unknownCodes.length ? ` (scored as DSQ: ${[...new Set(b.unknownCodes)].join(', ')})` : '')
    : 'no scores yet'
  const boats = r.rotation ? `, rotation for ${r.rotation.rows.length} boats` : ''
  return store(job, pages, r.status, summary + boats, () => writeRegatta(job.conn, r))
}

/** Store a rotation posted or changed after the scores and RP last did. */
async function writeRotationOnly(job: Job, pages: Record<string, Validators>, rotation: RotationsPage | null): Promise<Outcome> {
  const { conn, key, why } = job
  const [[regatta]] = await conn.query<mysql.RowDataPacket[]>('SELECT id FROM regattas WHERE source_key = ?', [key])
  if (!regatta) return record(job, pages, 'unchanged', null, false)
  const summary = rotation ? `rotation for ${rotation.rows.length} boats` : 'no rotation'
  if (DRY_RUN) {
    log(`${key} [${why}]: would store ${summary}`)
    return 'updated'
  }
  await conn.beginTransaction()
  const { unmatched } = await writeRotation(conn, regatta.id, rotation)
  await record(job, pages, 'updated', null, false)
  await conn.commit()
  log(`${key} [${why}]: ${summary}${unmatched ? `; ${unmatched} rotation rows match no team` : ''}`)
  return 'updated'
}

/** A regatta's scoring by its own page, for one asked for that isn't in a list read on this run. */
async function postedScoring(key: string): Promise<string | null> {
  const page = await getPage(`${key}/`)
  return page.status === 'changed' ? (parseDetails(page.html)?.scoring ?? null) : null
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message.slice(0, 500)}` : err)
  process.exit(1)
})
