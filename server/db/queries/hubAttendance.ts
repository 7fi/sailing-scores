/**
 * Who came to the team's practices. A practice is unknown until a manager saves it. What's saved is about the people
 * on the list at that moment, so nothing here looks at the roster, which may change later.
 */
import type { AttendanceMark, HubAttendance, HubMarking, HubPerson } from '../../../shared/types/hub'
import type { HubAttendanceInput } from '../../../shared/validation/schemas'
import { localTime, timeOfDay, today, type Clock } from '../../notifications/rules'
import { connExec, connQuery, query, queryOne, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { LIST_ROW, LIST_ROW_JOINS, listedPeople, peopleByKey, personFinder, type ListRow } from './hub'

/** Whether a practice has started, or for one without a time, whether its day has come. */
export const hasBegun = (startDate: string, startTime: string | null, clock: Clock) =>
  startDate < today(clock) || (startDate === today(clock) && (!startTime || startTime.slice(0, 5) <= timeOfDay(clock)))

async function savedMarks(eventId: number, people: HubPerson[]): Promise<HubMarking['marks']> {
  const rows = await query<ListRow & { mark: AttendanceMark }>(`SELECT l.mark, ${LIST_ROW} FROM hub_attendance l ${LIST_ROW_JOINS} WHERE l.event_id = ?`, [eventId])
  const find = personFinder(people)
  return rows.map((r) => ({ person: find(r), mark: r.mark })).sort((a, b) => a.person.name.localeCompare(b.person.name))
}

export async function eventMarks(eventId: number, people: HubPerson[], timeZone: string): Promise<HubMarking> {
  const [event, marks] = await Promise.all([
    queryOne<{ version: number; at: Date | null; name: string | null }>(
      `SELECT e.attendance_version AS version, e.attendance_at AS at, u.name
         FROM hub_events e LEFT JOIN \`user\` u ON u.id = e.attendance_by WHERE e.id = ?`,
      [eventId],
    ),
    savedMarks(eventId, people),
  ])
  return { version: event?.version ?? 0, saved: event?.at ? { ...localTime(event.at, timeZone), by: event.name } : null, marks }
}

/** Lock a practice whose marks are about to change. Refuses if someone else has saved them since `version`. */
async function lockForMarks(conn: Conn, teamId: number, eventId: number, version: number, clock: Clock) {
  const [event] = await connQuery<{ kind: string; start_date: string; start_time: string | null; version: number; by_name: string | null }>(
    conn,
    `SELECT e.kind, e.start_date, e.start_time, e.attendance_version AS version, (SELECT u.name FROM \`user\` u WHERE u.id = e.attendance_by) AS by_name
       FROM hub_events e WHERE e.id = ? AND e.team_id = ? AND e.removed_at IS NULL FOR UPDATE`,
    [eventId, teamId],
  )
  if (!event) notFound('Event')
  if (event.kind !== 'practice') fail(409, 'Attendance is for practices.')
  if (!hasBegun(event.start_date, event.start_time, clock)) fail(409, "This practice hasn't started yet.")
  if (event.version !== version) {
    fail(409, `${event.by_name ?? 'Another manager'} changed the attendance while you were marking. The list now has their marks with yours on top. Check it, then save again.`)
  }
}

/** Save who came, in place of what was there. */
export async function saveAttendance(teamId: number, eventId: number, userId: string, input: HubAttendanceInput, people: HubPerson[], clock: Clock) {
  // People who have left the roster, or the team, can still have been there.
  const [roster, before] = await Promise.all([listedPeople('hub_event_roster', eventId, people), savedMarks(eventId, people)])
  const chosen = peopleByKey(input.marks.map((m) => m.person), people, [...roster, ...before.map((m) => m.person)])
  const marks = new Map(input.marks.map((m) => [m.person, m.mark]))
  await withTransaction(async (conn) => {
    await lockForMarks(conn, teamId, eventId, input.version, clock)
    await connExec(conn, 'DELETE FROM hub_attendance WHERE event_id = ?', [eventId])
    await connExec(conn, 'INSERT INTO hub_attendance (event_id, sailor_id, user_id, mark) VALUES ?', [
      chosen.map((p) => [eventId, p.sailorId, p.sailorId ? null : p.userId, marks.get(p.key)]),
    ])
    await connExec(conn, 'UPDATE hub_events SET attendance_at = UTC_TIMESTAMP(), attendance_by = ?, attendance_version = attendance_version + 1 WHERE id = ?', [userId, eventId])
  })
}

/** Back to nobody having said who came. */
export async function clearAttendance(teamId: number, eventId: number, userId: string, version: number, clock: Clock) {
  await withTransaction(async (conn) => {
    await lockForMarks(conn, teamId, eventId, version, clock)
    await connExec(conn, 'DELETE FROM hub_attendance WHERE event_id = ?', [eventId])
    await connExec(conn, 'UPDATE hub_events SET attendance_at = NULL, attendance_by = ?, attendance_version = attendance_version + 1 WHERE id = ?', [userId, eventId])
  })
}

/** Seasons the team has had practices in, and the one in progress, newest first. */
function practiceSeasons(teamId: number, day: string) {
  return query<{ slug: string; name: string }>(
    `SELECT s.slug, s.name FROM seasons s
      WHERE s.start_date <= ? AND (s.end_date >= ? OR EXISTS(
        SELECT 1 FROM hub_events e WHERE e.team_id = ? AND e.kind = 'practice' AND e.removed_at IS NULL AND e.start_date BETWEEN s.start_date AND s.end_date))
      ORDER BY s.start_date DESC`,
    [day, day, teamId],
  )
}

interface PracticeRow {
  id: number
  title: string
  date: string
  start_time: string | null
}

/** Everyone's marks from one day to another, or with `only`, what was put down for that one account. */
export async function teamAttendance(
  teamId: number,
  { from, to, season }: { from: string; to: string; season: string | null },
  only: string | null,
  people: HubPerson[],
  clock: Clock,
): Promise<HubAttendance> {
  const PRACTICES = "e.team_id = ? AND e.kind = 'practice' AND e.removed_at IS NULL AND e.start_date BETWEEN ? AND ?"
  const columns = 'e.id, e.title, e.start_date AS date, e.start_time'
  const [rows, marked, unmarked, seasons] = await Promise.all([
    query<ListRow & { event_id: number; mark: AttendanceMark }>(
      `SELECT l.event_id, l.mark, ${LIST_ROW}
         FROM hub_events e JOIN hub_attendance l ON l.event_id = e.id ${LIST_ROW_JOINS}
        WHERE ${PRACTICES} AND e.attendance_at IS NOT NULL ${only ? 'AND (l.user_id = ? OR s.user_id = ?)' : ''}
        ORDER BY e.start_date, e.start_time, e.id`,
      [teamId, from, to, ...(only ? [only, only] : [])],
    ),
    query<PracticeRow>(`SELECT ${columns} FROM hub_events e WHERE ${PRACTICES} AND e.attendance_at IS NOT NULL ORDER BY e.start_date, e.start_time, e.id`, [teamId, from, to]),
    only
      ? []
      : query<PracticeRow>(
          `SELECT ${columns} FROM hub_events e
            WHERE ${PRACTICES} AND e.attendance_at IS NULL AND (e.start_date < ? OR (e.start_date = ? AND (e.start_time IS NULL OR e.start_time <= ?)))
            ORDER BY e.start_date DESC, e.start_time DESC`,
          [teamId, from, to, today(clock), today(clock), timeOfDay(clock)],
        ),
    practiceSeasons(teamId, today(clock)),
  ])
  const find = personFinder(people)
  const onTeam = new Set(people.map((p) => p.key))
  const byPerson = Map.groupBy(rows.map((r) => ({ person: find(r), event: r.event_id, mark: r.mark })), (r) => r.person.key)
  const theirs = new Set(rows.map((r) => r.event_id))
  return {
    from,
    to,
    season,
    seasons,
    practices: marked.filter((p) => !only || theirs.has(p.id)).map((p) => ({ id: p.id, title: p.title, date: p.date, startTime: p.start_time?.slice(0, 5) ?? null })),
    unmarked: unmarked.map(({ id, title, date }) => ({ id, title, date })),
    people: [...byPerson.values()]
      .map((list) => ({ person: list[0]!.person, onTeam: onTeam.has(list[0]!.person.key), marks: list.map(({ event, mark }) => ({ event, mark })) }))
      .sort((a, b) => a.person.name.localeCompare(b.person.name)),
  }
}
