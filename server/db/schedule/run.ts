/**
 * Reading the schedule: fetch the sheets, work out what changed, and store it in one transaction. Run by the sync every six
 * hours, and by itself with `npm run db:sync -- --schedule`.
 */
import type mysql from 'mysql2/promise'
import type { ScheduleReport, ScheduleSource } from '../../../shared/types/schedule'
import { fetchRows, fetchTabs, requestCount } from './fetch'
import { makePlan, type Reading } from './plan'
import { SOURCES, currentTabs, readTab, tabPeriod, type Tab } from './sources'
import { addDays } from '../../../shared/utils/weekend'
import { batch, type Statement } from '../statements'
import { applyPlan, loadState } from './store'

const EVERY_MINUTES = 6 * 60
/** The results sync waits for this one, so it doesn't wait for a slow answer to every request. */
const TIME_LIMIT_MS = 60_000
/** Sheets get new tabs a few times a year, and one for a season that's months away changes little. */
const DAILY_MINUTES = 23 * 60
const FAR_OFF_DAYS = 60

export interface ScheduleOptions {
  today: string
  dryRun: boolean
  /** Believe a sheet that lost most of its events. */
  force: boolean
  log: (line: string) => void
}

const rows = async <T>(conn: mysql.Connection, sql: string, params: unknown[] = []): Promise<T[]> => (await conn.query(sql, params))[0] as T[]
const message = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 255)

/** Whether it's six hours since the last reading. One that failed counts: the sheets are someone else's. */
export async function scheduleIsDue(conn: mysql.Connection): Promise<boolean> {
  // A few minutes' slack, or a timer that runs every ten would drift by ten each time.
  const [last] = await rows<{ minutes: number | null }>(conn, 'SELECT TIMESTAMPDIFF(MINUTE, MAX(started_at), UTC_TIMESTAMP()) AS minutes FROM schedule_runs')
  return last?.minutes == null || last.minutes >= EVERY_MINUTES - 5
}

/** With how many minutes ago it was listed and read. */
type KnownTab = Tab & { listed: number; read: number | null }

/** The tabs of every sheet, asking for the lists that are a day old. A sheet whose list can't be read keeps the tabs it had. */
async function findTabs(conn: mysql.Connection, { dryRun, log }: ScheduleOptions, inTime: () => void): Promise<KnownTab[]> {
  const known = await rows<KnownTab>(
    conn,
    `SELECT source, gid, name, TIMESTAMPDIFF(MINUTE, listed_at, UTC_TIMESTAMP()) AS listed, TIMESTAMPDIFF(MINUTE, read_at, UTC_TIMESTAMP()) AS \`read\`
       FROM schedule_tabs`,
  )
  // ICSA's two schedules are tabs of one sheet.
  const sheets: Partial<Record<ScheduleSource, ScheduleSource[]>> = { icsa: ['icsa', 'offshore'] }
  const tabs: KnownTab[] = []
  for (const source of SOURCES.filter((s) => s !== 'offshore')) {
    const had = known.filter((t) => (sheets[source] ?? [source]).includes(t.source))
    if (had.length && had.every((t) => t.listed < DAILY_MINUTES)) {
      tabs.push(...had)
      continue
    }
    try {
      inTime()
      const listed = (await fetchTabs(source)).flatMap((t) => (sheets[source] ?? [source]).map((s) => ({ ...t, name: t.name.slice(0, 120), source: s })))
      const wanted = listed.filter((t) => currentTabs([t], '').length)
      tabs.push(...wanted.map((t) => ({ ...t, listed: 0, read: had.find((h) => h.gid === t.gid && h.source === t.source)?.read ?? null })))
      if (dryRun || !wanted.length) continue
      await conn.query('DELETE FROM schedule_tabs WHERE source IN (?) AND gid NOT IN (?)', [sheets[source] ?? [source], wanted.map((t) => t.gid)])
      await conn.query('INSERT INTO schedule_tabs (source, gid, name, listed_at) VALUES ? ON DUPLICATE KEY UPDATE name = VALUES(name), listed_at = UTC_TIMESTAMP()', [
        wanted.map((t) => [t.source, t.gid, t.name, new Date()]),
      ])
    } catch (err) {
      log(`schedule: ${source}: couldn't list the tabs: ${message(err)}`)
      tabs.push(...had)
    }
  }
  return tabs
}

/** Read the sheets and store what changed. A tab that can't be read changes nothing. */
export async function readSchedule(conn: mysql.Connection, options: ScheduleOptions): Promise<ScheduleReport> {
  const { today, dryRun, force, log } = options
  const started = new Date()
  let runId = 0
  if (!dryRun) {
    const [run] = await conn.query<mysql.ResultSetHeader>('INSERT INTO schedule_runs (started_at) VALUES (UTC_TIMESTAMP())')
    runId = run.insertId
    await conn.query('DELETE FROM schedule_runs WHERE started_at < UTC_TIMESTAMP() - INTERVAL 60 DAY')
  }

  const inTime = () => {
    if (Date.now() - started.getTime() > TIME_LIMIT_MS) throw new Error('left for next time: the others took too long')
  }
  const readings: Reading[] = []
  const tabs: ScheduleReport['tabs'] = []
  const isDue = (t: KnownTab) => dryRun || force || t.read == null || t.read >= DAILY_MINUTES || tabPeriod(t)!.from <= addDays(today, FAR_OFF_DAYS)
  const all = await findTabs(conn, options, inTime)
  for (const tab of currentTabs(all, today).filter(isDue)) {
    try {
      inTime()
      const events = readTab(tab, await fetchRows(tab))
      if (!events.length) throw new Error('no events found on it')
      readings.push({ tab, events })
      tabs.push({ ...pick(tab), events: events.length, error: null })
    } catch (err) {
      tabs.push({ ...pick(tab), events: 0, error: message(err) })
    }
  }

  let report: ScheduleReport
  const db = batch(conn)
  if (!dryRun) db.later(['START TRANSACTION'])
  try {
    const state = await loadState(db, today)
    const plan = makePlan(state, readings, today, { force, tabs: all })
    report = { ...plan.report, tabs, requests: requestCount }
    if (!dryRun) {
      await applyPlan(db, plan, state, today, readings.map((r) => r.tab))
      await db.run([
        ...tabs.map((t): Statement => [
          'UPDATE schedule_tabs SET error = ?, read_at = IF(?, UTC_TIMESTAMP(), read_at) WHERE source = ? AND gid = ?',
          [t.error, !t.error, t.source, t.gid],
        ]),
        ['UPDATE schedule_runs SET finished_at = UTC_TIMESTAMP(), report = ? WHERE id = ?', [JSON.stringify(report), runId]],
        ['COMMIT'],
      ])
    }
  } catch (err) {
    if (!dryRun) {
      await conn.query('ROLLBACK')
      const failed: ScheduleReport = { tabs, added: [], attached: [], changed: [], gone: [], unmatched: [], unknownCodes: [], warnings: [`Nothing was stored: ${message(err)}`], requests: requestCount }
      await conn.query('UPDATE schedule_runs SET report = ? WHERE id = ?', [JSON.stringify(failed), runId])
    }
    throw err
  }
  describe(report, options, (Date.now() - started.getTime()) / 1000)
  return report
}

const pick = ({ source, gid, name }: Tab) => ({ source, gid, name })

function describe(r: ScheduleReport, { dryRun, log }: ScheduleOptions, seconds: number) {
  const say = (what: string, events: { source: string; name: string; startDate: string; note?: string }[]) => {
    for (const e of events) log(`schedule: ${what} ${e.startDate} ${e.name} (${e.source})${e.note ? `: ${e.note}` : ''}`)
  }
  // Everything on a dry run, and what's worth knowing on a real one.
  if (dryRun) {
    say('would add', r.added)
    say('would leave out', r.unmatched)
  }
  say(dryRun ? 'would attach' : 'attached', r.attached)
  say(dryRun ? 'would change' : 'changed', r.changed)
  say(dryRun ? 'would take off' : 'gone', r.gone)
  for (const t of r.tabs) if (t.error) log(`schedule: couldn't read ${t.name} (${t.source}): ${t.error}`)
  for (const w of r.warnings) log(`schedule: ${w}`)
  if (r.unknownCodes.length) log(`schedule: unknown codes: ${r.unknownCodes.map((c) => `${c.code} (${c.source})`).join(', ')}`)
  const counts = [
    `${r.tabs.filter((t) => !t.error).length} of ${r.tabs.length} tabs`, `${r.added.length} added`, `${r.attached.length} attached`, `${r.changed.length} changed`,
    `${r.gone.length} gone`, `${r.unmatched.length} not used`,
  ]
  log(`${dryRun ? '[dry run] ' : ''}schedule: ${counts.join(', ')} · ${r.requests} requests · ${seconds.toFixed(1)} s`)
}
