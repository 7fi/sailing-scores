/**
 * /admin/schedule: what the last reading of the season's schedule did, and putting right what it got wrong. The matching
 * (../schedule/match.ts) only acts when it's sure, so this lists what it wasn't sure of.
 */
import type { AdminSchedule, ScheduleReport, ScheduleSource, StoredReportEvent } from '../../../shared/types/schedule'
import { SCHEDULE_SHEETS, readLabel } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import { getPool, query, queryOne, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import type { ListedEvent } from '../schedule/event'
import { joinRegattas } from '../schedule/join'
import { POSSIBLE, compare, sameNameApart, type Subject } from '../schedule/match'
import { PAST_DAYS, hostsOf, subjectOf, type StoredRegatta } from '../schedule/plan'
import { SCHEDULE_ONLY, addRegattas, loadRegattas, loadTeams, refreshSchedules } from '../schedule/store'
import { SOURCES } from '../schedule/sources'
import { batchOver, oneByOne, type Batch } from '../statements'
import { summariesByIds } from './regattas'

type EventRow = { id: number; source: ScheduleSource; name: string; start_date: string; end_date: string; regatta_id: number | null; note: string | null; data: ListedEvent | string }

const parsed = (data: EventRow['data']) => (typeof data === 'string' ? (JSON.parse(data) as ListedEvent) : data)
const sheet = (source: ScheduleSource) => SCHEDULE_SHEETS[source].name

export async function adminSchedule(today: string, timeZone: string): Promise<AdminSchedule> {
  const since = addDays(today, -PAST_DAYS)
  const [run, { regattas, teams }, events, apart, others] = await Promise.all([
    queryOne<{ started_at: Date; finished_at: Date | null; report: ScheduleReport | string | null }>(
      'SELECT started_at, finished_at, report FROM schedule_runs ORDER BY id DESC LIMIT 1',
    ),
    loadRegattas(batchOver(oneByOne(getPool())), since),
    query<EventRow>(
      `SELECT id, source, name, start_date, end_date, regatta_id, note, data FROM schedule_events
        WHERE end_date >= ? AND gone_at IS NULL ORDER BY start_date, name`,
      [since],
    ),
    query<{ event_id: number; regatta_id: number }>('SELECT event_id, regatta_id FROM schedule_event_not'),
    query<{ id: number; techscore: 0 | 1; hidden: 0 | 1 }>(
      'SELECT id, source_key IS NOT NULL AS techscore, hidden_at IS NOT NULL AS hidden FROM regattas WHERE start_date >= ? AND end_date >= ?',
      [addDays(since, -31), since],
    ),
  ])
  const about = new Map(others.map((o) => [o.id, o]))
  const shown = regattas.filter((r) => about.get(r.id) && !about.get(r.id)!.hidden)
  const eventsOf = Map.groupBy(events.filter((e) => e.regatta_id), (e) => e.regatta_id!)
  const sourcesOf = (r: StoredRegatta) => (eventsOf.get(r.id) ?? []).map((e) => e.source)
  const different = new Set(apart.map((a) => `${a.event_id}:${a.regatta_id}`))
  const saidDifferent = (a: number, b: number) => (eventsOf.get(a) ?? []).some((e) => different.has(`${e.id}:${b}`))
  const alike = (a: Subject, b: Subject) => compare(a, b)?.score ?? (sameNameApart(a, b) ? 1 : 0)
  const rank = (r: StoredRegatta) => (r.scheduleOnly ? 1 + Math.min(...sourcesOf(r).map((s) => SOURCES.indexOf(s))) : 0)

  const pairs = shown.filter((r) => r.scheduleOnly).flatMap((a) =>
    shown.flatMap((b) => {
      if (a.id === b.id || (b.scheduleOnly && b.id < a.id)) return []
      // One sheet listing both says they're two.
      if (sourcesOf(a).some((s) => sourcesOf(b).includes(s))) return []
      if (alike(a, b) < POSSIBLE || saidDifferent(a.id, b.id) || saidDifferent(b.id, a.id)) return []
      return [rank(b) <= rank(a) ? { keep: b, gone: a } : { keep: a, gone: b }]
    }),
  )
  const unmatched = events
    .filter((e) => !e.regatta_id && e.note && e.start_date >= today)
    .map((e) => {
      const event = parsed(e.data)
      const subject = subjectOf(event, hostsOf(event, teams))
      const like = shown
        .filter((r) => !sourcesOf(r).includes(e.source))
        .map((r) => ({ r, score: alike(subject, r) }))
        .filter((x) => x.score >= POSSIBLE)
      return { event: e, like: like.sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.r) }
    })
  const joins = shown.filter((r) => (eventsOf.get(r.id)?.length ?? 0) > (r.scheduleOnly ? 1 : 0))

  const summaries = await summariesByIds([
    ...new Set([...pairs.flatMap((p) => [p.keep, p.gone]), ...unmatched.flatMap((u) => u.like), ...joins].map((r) => r.id)),
  ])
  const from = (r: StoredRegatta) =>
    about.get(r.id)!.techscore ? 'techscore' : r.scheduleOnly ? sheet(SOURCES.find((s) => sourcesOf(r).includes(s)) ?? 'icsa') : 'made here'
  const toRegatta = (r: StoredRegatta) => ({ regatta: summaries.get(r.id)!, from: from(r) })
  const toEvent = (e: EventRow): StoredReportEvent => ({
    id: e.id,
    source: e.source,
    name: e.name,
    startDate: e.start_date,
    endDate: e.end_date,
    host: parsed(e.data).host,
    ...(e.note && !e.regatta_id ? { note: e.note } : {}),
  })
  const byDate = (a: StoredRegatta, b: StoredRegatta) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name)
  return {
    readAt: run ? readLabel(run.started_at, timeZone) : null,
    finished: !!run?.finished_at,
    report: typeof run?.report === 'string' ? (JSON.parse(run.report) as ScheduleReport) : (run?.report ?? null),
    duplicates: pairs.sort((a, b) => byDate(a.keep, b.keep)).map((p) => ({ keep: toRegatta(p.keep), gone: toRegatta(p.gone) })),
    unmatched: unmatched.map((u) => ({ event: toEvent(u.event), like: u.like.map((r) => summaries.get(r.id)!) })),
    joins: joins.sort(byDate).map((r) => ({ ...toRegatta(r), events: eventsOf.get(r.id)!.map(toEvent) })),
    regattas: shown.sort(byDate).map((r) => ({ id: r.id, name: r.name, startDate: r.start, endDate: r.end, scheduled: r.scheduleOnly })),
  }
}

// ---------------------------------------------------------------- putting it right

/** Run `fn` in a transaction while no sync is running, which could be storing the same regattas. */
async function repair<T>(fn: (db: Batch) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection()
  try {
    const [[lock]] = (await conn.query("SELECT GET_LOCK('techscore_sync', 5) AS got")) as unknown as [{ got: number }[]]
    if (!lock?.got) fail(409, 'The site is copying results from techscore right now. Try again in a minute.')
    try {
      return await withTransaction(async (transaction) => {
        const db = batchOver(oneByOne(transaction))
        const result = await fn(db)
        await db.run([])
        return result
      })
    } finally {
      await conn.query("SELECT RELEASE_LOCK('techscore_sync')")
    }
  } finally {
    conn.release()
  }
}

/** Make one regatta of two. Only one that's here because of the schedule can go into another. */
export function joinScheduled(keep: number, gone: number, today: string) {
  return repair(async (db) => {
    const [found] = (await db.run([
      [`SELECT r.id, ${SCHEDULE_ONLY} AS schedule_only FROM regattas r WHERE r.id IN (?) FOR UPDATE`, [[keep, gone]]],
    ])) as [{ id: number; schedule_only: 0 | 1 }[]]
    if (keep === gone || found.length < 2) fail(409, 'One of these regattas is no longer there. Reload the page.')
    if (!found.find((r) => r.id === gone)!.schedule_only) fail(409, "Only a regatta that's just on the schedule can go into another. This one has results or was made here.")
    await joinRegattas(db, keep, gone)
    await refreshSchedules(db, [keep], await loadTeams(db), today)
  })
}

/** Say two regattas are different, so they aren't suggested or joined by themselves. */
export function keepApart(a: number, b: number) {
  return repair(async (db) => {
    db.later(
      ['INSERT IGNORE INTO schedule_event_not (event_id, regatta_id) SELECT id, ? FROM schedule_events WHERE regatta_id = ?', [b, a]],
      ['INSERT IGNORE INTO schedule_event_not (event_id, regatta_id) SELECT id, ? FROM schedule_events WHERE regatta_id = ?', [a, b]],
    )
  })
}

/** Say which regatta an event is, or with null that it's one of its own, which is then added. Gives the regatta's id. */
export function placeEvent(eventId: number, regattaId: number | null, today: string) {
  return repair(async (db) => {
    const [[event], targets] = (await db.run([
      ['SELECT id, source, regatta_id, data FROM schedule_events WHERE id = ? AND gone_at IS NULL FOR UPDATE', [eventId]],
      ['SELECT r.id, EXISTS(SELECT 1 FROM schedule_events e WHERE e.regatta_id = r.id AND e.id <> ? AND e.gone_at IS NULL AND e.source = (SELECT source FROM schedule_events WHERE id = ?)) AS has_one FROM regattas r WHERE r.id = ?', [eventId, eventId, regattaId]],
    ])) as [Pick<EventRow, 'id' | 'source' | 'regatta_id' | 'data'>[], { id: number; has_one: 0 | 1 }[]]
    if (!event) notFound('Event')
    if (regattaId && !targets[0]) notFound('Regatta')
    if (targets[0]?.has_one) fail(409, `That regatta already has another event from ${sheet(event.source)}'s sheet.`)
    const old = event.regatta_id
    if (regattaId && old === regattaId) return regattaId
    if (old) {
      const [[left]] = (await db.run([
        [`SELECT ${SCHEDULE_ONLY} AS schedule_only, (SELECT COUNT(*) FROM schedule_events e WHERE e.regatta_id = r.id) AS events FROM regattas r WHERE r.id = ?`, [old]],
      ])) as [{ schedule_only: 0 | 1; events: number }[]]
      if (left?.schedule_only && left.events < 2) fail(409, 'This regatta is only here because of that event. Join the two regattas instead.')
      db.later(['INSERT IGNORE INTO schedule_event_not (event_id, regatta_id) VALUES (?, ?)', [eventId, old]])
    }
    const target = regattaId ?? (await addRegattas(db, [parsed(event.data)]))[0]!
    db.later(
      ['UPDATE schedule_events SET regatta_id = ?, note = NULL WHERE id = ?', [target, eventId]],
      ['DELETE FROM schedule_event_not WHERE event_id = ? AND regatta_id = ?', [eventId, target]],
    )
    await refreshSchedules(db, [target, ...(old ? [old] : [])], await loadTeams(db), today)
    return target
  })
}
