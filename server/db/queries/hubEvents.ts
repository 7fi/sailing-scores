/**
 * The team hub's events. A team's regattas are events too: the ones it hosts, is entered in or is
 * scheduled for are added by themselves (addTeamRegattas), and managers can add others it's going to.
 * One the team drops out of, or that's called off, stays and says so. What's planned for one is for the managers alone until
 * they publish it (./hubPublish.ts).
 */
import type { AttendanceMark, HubCarMode, HubEvent, HubEventDetails, HubEventKind, HubPerson, HubRegattaOption, RsvpAnswer } from '../../../shared/types/hub'
import { repeatDates } from '../../../shared/utils/calendar'
import { addDays } from '../../../shared/utils/weekend'
import type { HubEventInput, HubNewEventInput, HubRegattaEventInput, HubRosterInput } from '../../../shared/validation/schemas'
import type { Clock } from '../../notifications/rules'
import { connExec, connQuery, query, queryOne, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { isCoach, isManager, isOnRoster, isSailorGoing, listedPeople, peopleByKey, setPeople } from './hub'
import { sailorsChannel } from './hubChannels'
import { eventMarks, hasBegun } from './hubAttendance'
import { eventRides } from './hubCars'
import { draftPeople, publishedLineup, publishedPeople, publishedPlaces } from './hubLineups'
import { answerCounts, eventAnswers, eventPairs, keepInPairs } from './hubPractices'
import { reminderState } from './hubReminders'
import { summariesByIds } from './regattas'
import { teamRp } from './rpGaps'
import { teamStandings } from './schedule'

/** A year of practices three times a week. */
const MAX_REPEATS = 160

interface EventRow {
  id: number
  regatta_id: number | null
  kind: HubEventKind
  title: string
  start_date: string
  end_date: string
  start_time: string | null
  end_time: string | null
  location: string | null
  notes: string | null
  planning: 0 | 1
  everyone: 0 | 1
  roster_count: number
  asks_rsvp: 0 | 1
  has_pairs: 0 | 1
  cars: HubCarMode
  on_roster: 0 | 1
  answer: RsvpAnswer | null
  ride: 'driver' | 'rider' | 'own' | null
  my_mark: AttendanceMark | null
  attendance_at: Date | null
  can_chat: 0 | 1
  channel_id: number
  sailors_chat: 0 | 1
}

/** The viewer's own row of a table with a sailor_id and a user_id. `u` is the viewer. */
const own = (table: string, column: string) =>
  `(SELECT ${column} FROM ${table} o LEFT JOIN sailors os ON os.id = o.sailor_id
     WHERE o.event_id = e.id AND (o.user_id = u.id OR os.user_id = u.id) LIMIT 1)`

/** Events for the user `u`, whose id comes first in the parameters. */
const EVENTS = `
  SELECT e.id, e.regatta_id, e.kind, COALESCE(e.title, r.name) AS title,
         COALESCE(e.start_date, r.start_date) AS start_date, COALESCE(e.end_date, r.end_date) AS end_date,
         e.start_time, e.end_time, e.location, e.notes, e.planning, e.everyone, e.asks_rsvp, e.has_pairs, e.cars, e.attendance_at, c.id AS channel_id,
         IF(e.cars = 'off', NULL, ${own('hub_car_people', "CASE WHEN o.car_id IS NULL THEN 'own' WHEN o.driver THEN 'driver' ELSE 'rider' END")}) AS ride,
         IF(e.attendance_at IS NULL, NULL, ${own('hub_attendance', 'o.mark')}) AS my_mark,
         (SELECT COUNT(*) FROM hub_event_roster n WHERE n.event_id = e.id)
           + IF(e.planning, (SELECT COUNT(*) FROM hub_lineup_seats d WHERE d.event_id = e.id AND NOT d.published
                                AND NOT EXISTS(SELECT 1 FROM hub_event_roster n WHERE n.event_id = e.id AND n.sailor_id = d.sailor_id)), 0) AS roster_count,
         COALESCE((SELECT a.answer FROM hub_rsvps a WHERE a.event_id = e.id AND a.user_id = u.id), IF(${isCoach('e.team_id', 'u.id')}, 'going', NULL)) AS answer,
         ${isOnRoster('e', 'u.id')} AS on_roster, ${isOnRoster('e', 'u.id')} OR ${isManager('e.team_id', 'u.id')} AS can_chat,
         e.regatta_id IS NOT NULL AND ${isSailorGoing('e', 'u.id')} AS sailors_chat
    FROM hub_events e
    JOIN hub_channels c ON c.event_id = e.id AND NOT c.sailors_only
    JOIN \`user\` u ON u.id = ?
    LEFT JOIN regattas r ON r.id = e.regatta_id
   WHERE e.removed_at IS NULL`

/** Who is looking, and when. */
export interface Viewer {
  userId: string
  manager: boolean
  clock: Clock
}

/** Events as this viewer may see them: of a regatta that's still being planned, a sailor gets only what's public. */
async function visibleEvents({ userId, manager }: Viewer, more: string, params: unknown[]): Promise<EventRow[]> {
  const rows = await query<EventRow>(`${EVENTS} ${more}`, [userId, ...params])
  const publicPart = { start_time: null, end_time: null, location: null, notes: null, everyone: 0, roster_count: 0, cars: 'off', ride: null } as const
  return rows.map((e) => (e.planning && !manager ? { ...e, ...publicPart } : e))
}

/** How many came to each practice that has been marked, and how many were on its list. */
async function attendanceCounts(eventIds: number[]) {
  if (!eventIds.length) return new Map<number, { came: number; people: number }>()
  const rows = await query<{ id: number; came: number; people: number }>(
    "SELECT event_id AS id, COUNT(IF(mark IN ('there', 'late'), 1, NULL)) AS came, COUNT(*) AS people FROM hub_attendance WHERE event_id IN (?) GROUP BY event_id",
    [eventIds],
  )
  return new Map(rows.map(({ id, came, people }) => [id, { came, people }]))
}

const isGoing = (e: EventRow) => !!e.on_roster && !(e.asks_rsvp && e.answer === 'not_going')
const isPractice = (e: EventRow) => e.kind === 'practice'
const started = (e: EventRow, clock: Clock) => hasBegun(e.start_date, e.start_time, clock)

async function toEvents(teamId: number, rows: EventRow[], { userId, manager, clock }: Viewer): Promise<HubEvent[]> {
  const regattaIds = rows.flatMap((r) => r.regatta_id ?? [])
  const [regattas, standings, places, counts, attendance] = await Promise.all([
    summariesByIds(regattaIds),
    teamStandings(teamId, regattaIds),
    publishedPlaces(userId, rows.filter((r) => r.regatta_id).map((r) => r.id)),
    answerCounts(rows.filter((r) => r.asks_rsvp).map((r) => r.id)),
    attendanceCounts(manager ? rows.filter((r) => isPractice(r) && r.attendance_at).map((r) => r.id) : []),
  ])
  return rows.map((e) => ({
    id: e.id,
    kind: e.kind,
    title: e.title,
    startDate: e.start_date,
    endDate: e.end_date,
    startTime: e.start_time?.slice(0, 5) ?? null,
    endTime: e.end_time?.slice(0, 5) ?? null,
    location: e.location,
    regatta: (e.regatta_id && regattas.get(e.regatta_id)) || null,
    standing: (e.regatta_id && standings.get(e.regatta_id)) || null,
    planning: manager && !!e.planning,
    everyone: !!e.everyone,
    rosterCount: e.roster_count,
    onRoster: !!e.on_roster,
    place: places.find((p) => p.eventId === e.id)?.place ?? null,
    asksRsvp: !!e.asks_rsvp,
    answer: e.asks_rsvp && e.on_roster ? e.answer : null,
    goingCount: counts.get(e.id)?.going ?? 0,
    maybeCount: counts.get(e.id)?.maybe ?? 0,
    hasPairs: !!e.has_pairs,
    cars: e.cars,
    ride: e.cars !== 'off' && isGoing(e) ? (e.ride ?? 'none') : null,
    myMark: isPractice(e) ? e.my_mark : null,
    attendance: attendance.get(e.id) ?? null,
    toMark: manager && isPractice(e) && !e.attendance_at && started(e, clock),
  }))
}

/** The team's events that touch these dates, in order. Either end can be open. */
export async function hubEvents(teamId: number, viewer: Viewer, from: string | null, to: string | null): Promise<HubEvent[]> {
  const rows = await visibleEvents(
    viewer,
    `AND e.team_id = ?
       ${from ? 'AND COALESCE(e.end_date, r.end_date) >= ?' : ''}
       ${to ? 'AND COALESCE(e.start_date, r.start_date) <= ?' : ''}
     ORDER BY start_date, e.start_time IS NOT NULL, e.start_time, title`,
    [teamId, ...(from ? [from] : []), ...(to ? [to] : [])],
  )
  return toEvents(teamId, rows, viewer)
}

export async function hubEvent(teamId: number, eventId: number, viewer: Viewer, people: HubPerson[]): Promise<HubEventDetails> {
  const [row] = await visibleEvents(viewer, 'AND e.team_id = ? AND e.id = ?', [teamId, eventId])
  if (!row) notFound('Event')
  const begun = started(row, viewer.clock)
  const [[event], listed, picked, given, pairs, lineup, rp, marking] = await Promise.all([
    toEvents(teamId, [row], viewer),
    row.everyone || (row.planning && !viewer.manager) ? [] : listedPeople('hub_event_roster', row.id, people),
    viewer.manager && row.planning && !row.everyone ? draftPeople(row.id, people) : [],
    row.asks_rsvp ? eventAnswers(row.id) : new Map<string, RsvpAnswer>(),
    row.has_pairs ? eventPairs(row.id, people) : [],
    row.regatta_id ? publishedLineup(teamId, row.id, people) : null,
    row.regatta_id && viewer.manager ? teamRp(teamId, [row.regatta_id], viewer.clock) : null,
    viewer.manager && isPractice(row) && (begun || row.attendance_at) ? eventMarks(row.id, people, viewer.clock.timeZone) : null,
  ])
  const drafted = picked.filter((p) => !listed.some((l) => l.key === p.key))
  const roster = row.everyone ? people : [...listed, ...drafted]
  const answerOf = (p: HubPerson) => (p.userId && given.get(p.userId)) || (row.asks_rsvp && p.role === 'coach' ? 'going' : null)
  const answers = Object.fromEntries(roster.flatMap((p) => (answerOf(p) ? [[p.key, answerOf(p)!] as const] : [])))
  const [rides, reminder, sailorsChannelId] = await Promise.all([
    row.cars === 'off' ? { cars: [], own: [] } : eventRides(row.id, people, roster.filter((p) => answers[p.key] !== 'not_going')),
    viewer.manager && row.asks_rsvp && !begun
      ? reminderState({ id: row.id, startDate: row.start_date, startTime: row.start_time }, roster.filter((p) => !answers[p.key]), viewer.clock)
      : null,
    row.sailors_chat ? sailorsChannel(teamId, row.id) : null,
  ])
  return { ...event!, notes: row.notes, roster: listed, drafted, answers, pairs, rides, lineup, rp: (row.regatta_id && rp?.get(row.regatta_id)) || null, marking, reminder, channelId: row.channel_id, canChat: !!row.can_chat, sailorsChannelId }
}

/** The event's regatta (null for the team's own events), or 404. */
export async function eventRegatta(teamId: number, eventId: number): Promise<number | null> {
  const row = await queryOne<{ regatta_id: number | null }>(
    'SELECT regatta_id FROM hub_events WHERE id = ? AND team_id = ? AND removed_at IS NULL',
    [eventId, teamId],
  )
  if (!row) notFound('Event')
  return row.regatta_id
}

// ---------------------------------------------------------------- the team's own events

/** Give every event of the team that lacks one its chat. */
const addChannels = (conn: Conn, teamId: number) =>
  connExec(
    conn,
    `INSERT IGNORE INTO hub_channels (team_id, event_id)
     SELECT e.team_id, e.id FROM hub_events e
      WHERE e.team_id = ? AND NOT EXISTS(SELECT 1 FROM hub_channels c WHERE c.event_id = e.id AND NOT c.sailors_only)`,
    [teamId],
  )

/** The columns only practices use, off for any other kind. */
const practiceParts = (input: HubEventInput) => ({
  asks_rsvp: input.kind === 'practice' && input.asksRsvp,
  has_pairs: input.kind === 'practice' && input.hasPairs,
})

/** Add an event, or one per date when it repeats. Returns the first. */
export function createEvents(teamId: number, userId: string, input: HubNewEventInput, people: HubPerson[]) {
  const dates = input.repeat ? repeatDates(input.startDate, input.repeat.weekdays, input.repeat.until) : [input.startDate]
  if (dates.length > MAX_REPEATS) fail(422, `That makes ${dates.length} events. Add at most ${MAX_REPEATS} at a time.`)
  const roster = input.everyone ? [] : peopleByKey(input.people, people)
  const days = Math.round((Date.parse(input.endDate) - Date.parse(input.startDate)) / 86_400_000)
  return withTransaction(async (conn) => {
    const ids: number[] = []
    for (const date of dates) {
      const { insertId } = await connExec(
        conn,
        'INSERT INTO hub_events SET ?',
        [
          {
            team_id: teamId, kind: input.kind, title: input.title, start_date: date, end_date: addDays(date, days), start_time: input.startTime,
            end_time: input.endTime, location: input.location, notes: input.notes, everyone: input.everyone, cars: input.cars, ...practiceParts(input),
            created_by: userId,
          },
        ],
      )
      ids.push(insertId)
    }
    await addChannels(conn, teamId)
    await setPeople(conn, 'hub_event_roster', ids, roster)
    return { id: ids[0]!, count: ids.length }
  })
}

/** Change an event. For a regatta, `input` has only the team's own details. */
export async function updateEvent(eventId: number, input: HubEventInput | HubRegattaEventInput, people: HubPerson[]) {
  const roster = input.everyone ? [] : peopleByKey(input.people, people, await listedPeople('hub_event_roster', eventId, people))
  const { startTime, endTime, location, notes, everyone, cars } = input
  const own =
    'title' in input
      ? { kind: input.kind, title: input.title, start_date: input.startDate, end_date: input.endDate, ...practiceParts(input) }
      : {}
  await withTransaction(async (conn) => {
    await connExec(conn, 'UPDATE hub_events SET ? WHERE id = ?', [
      { ...own, start_time: startTime, end_time: endTime, location, notes, everyone, cars },
      eventId,
    ])
    // Whoever is in the published lineup is going: they come off by changing that.
    const sailing = everyone ? [] : await publishedPeople(conn, eventId, people)
    await setPeople(conn, 'hub_event_roster', [eventId], [...new Map([...roster, ...sailing].map((p) => [p.key, p])).values()])
    if (!everyone) await keepInPairs(conn, eventId, people, roster)
  })
}

/** Put one person on a regatta's roster, or take them off. */
export function setOnRoster(eventId: number, { person: key, on }: HubRosterInput, people: HubPerson[]) {
  return withTransaction(async (conn) => {
    await connQuery(conn, 'SELECT id FROM hub_events WHERE id = ? FOR UPDATE', [eventId])
    const others = (await listedPeople('hub_event_roster', eventId, people, conn)).filter((p) => p.key !== key)
    if (on) {
      const person = people.find((p) => p.key === key) ?? fail(422, "They're not on the team any more.")
      return setPeople(conn, 'hub_event_roster', [eventId], [...others, person])
    }
    const sailing = await publishedPeople(conn, eventId, people)
    if (sailing.some((p) => p.key === key)) fail(409, "They're in the lineup. Take them out of that first.")
    return setPeople(conn, 'hub_event_roster', [eventId], others)
  })
}

/** Delete an event with its chat. A regatta is only hidden, so it isn't added by itself again and can be put back. */
export async function removeEvent(eventId: number, isRegatta: boolean) {
  await query(isRegatta ? 'UPDATE hub_events SET removed_at = NOW() WHERE id = ?' : 'DELETE FROM hub_events WHERE id = ?', [eventId])
}

// ---------------------------------------------------------------- regattas

function insertRegattas(teamId: number, regattaIds: number[]) {
  return withTransaction(async (conn) => {
    await connExec(
      conn,
      "INSERT IGNORE INTO hub_events (team_id, regatta_id, kind, planning) SELECT ?, r.id, 'regatta', r.end_date >= CURRENT_DATE() FROM regattas r WHERE r.id IN (?)",
      [teamId, regattaIds],
    )
    await addChannels(conn, teamId)
  })
}

/**
 * Regatta `r` is one the team hosts, is entered in or is scheduled for, in this season or the next. The schedule goes
 * further ahead, but a list a year long hides what's coming up. Takes the team's id three times.
 */
export const TEAM_REGATTAS = `r.end_date >= COALESCE((SELECT MAX(start_date) FROM seasons WHERE start_date <= CURRENT_DATE()), CURRENT_DATE())
        AND (EXISTS(SELECT 1 FROM regatta_hosts h WHERE h.regatta_id = r.id AND h.team_id = ?)
             OR EXISTS(SELECT 1 FROM entries n WHERE n.regatta_id = r.id AND n.team_id = ?)
             OR EXISTS(SELECT 1 FROM regatta_schedule_teams st WHERE st.regatta_id = r.id AND st.team_id = ? AND st.status = 'scheduled'))
        AND r.start_date <= COALESCE((SELECT MAX(end_date) FROM (SELECT end_date FROM seasons WHERE end_date >= CURRENT_DATE() ORDER BY start_date LIMIT 2) near), r.start_date)
        AND r.hidden_at IS NULL`

/** Add the team's regattas that aren't events yet. */
export async function addTeamRegattas(teamId: number) {
  const missing = await query<{ id: number }>(
    `SELECT r.id FROM regattas r
      WHERE ${TEAM_REGATTAS}
        AND NOT EXISTS(SELECT 1 FROM hub_events e WHERE e.regatta_id = r.id AND e.team_id = ?)`,
    [teamId, teamId, teamId, teamId],
  )
  if (missing.length) await insertRegattas(teamId, missing.map((r) => r.id))
}

/** Coming regattas that aren't on the team's calendar, soonest first. */
export function regattaOptions(teamId: number, today: string): Promise<HubRegattaOption[]> {
  return query<HubRegattaOption>(
    `SELECT r.id, r.name, r.start_date AS startDate, r.end_date AS endDate
       FROM regattas r
      WHERE r.end_date >= ? AND r.hidden_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM hub_events e WHERE e.regatta_id = r.id AND e.team_id = ? AND e.removed_at IS NULL)
      ORDER BY r.start_date, r.name`,
    [today, teamId],
  )
}

/** Put a regatta on the team's calendar, back with its roster and chat if it was taken off before. */
export async function addRegatta(teamId: number, regattaId: number) {
  if (!(await queryOne('SELECT 1 FROM regattas WHERE id = ?', [regattaId]))) notFound('Regatta')
  await insertRegattas(teamId, [regattaId])
  await query('UPDATE hub_events SET removed_at = NULL WHERE team_id = ? AND regatta_id = ?', [teamId, regattaId])
  const event = await queryOne<{ id: number }>('SELECT id FROM hub_events WHERE team_id = ? AND regatta_id = ?', [teamId, regattaId])
  return { id: event!.id }
}
