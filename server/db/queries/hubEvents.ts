/**
 * The team hub's events. A team's regattas are events too: the ones it hosts or is entered in are
 * added by themselves (addTeamRegattas), and managers can add others it's going to, since
 * techscore doesn't list a regatta's teams until it has scores.
 */
import type { HubEvent, HubEventDetails, HubEventKind, HubPerson, HubRegattaOption } from '../../../shared/types/hub'
import { repeatDates } from '../../../shared/utils/calendar'
import { addDays } from '../../../shared/utils/weekend'
import type { HubEventInput, HubNewEventInput, HubRegattaEventInput } from '../../../shared/validation/schemas'
import { connExec, query, queryOne, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { isListed, isManager, listedPeople, peopleByKey, setPeople } from './hub'
import { summariesByIds } from './regattas'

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
  everyone: 0 | 1
  roster_count: number
  going: 0 | 1
  can_chat: 0 | 1
  channel_id: number
}

const GOING = `(e.everyone OR ${isListed('hub_event_roster', 'e.id', 'u.id')})`

/** Events for the user `u`, whose id comes first in the parameters. */
const EVENTS = `
  SELECT e.id, e.regatta_id, e.kind, COALESCE(e.title, r.name) AS title,
         COALESCE(e.start_date, r.start_date) AS start_date, COALESCE(e.end_date, r.end_date) AS end_date,
         e.start_time, e.end_time, e.location, e.notes, e.everyone, c.id AS channel_id,
         (SELECT COUNT(*) FROM hub_event_roster n WHERE n.event_id = e.id) AS roster_count,
         ${GOING} AS going, ${GOING} OR ${isManager('e.team_id', 'u.id')} AS can_chat
    FROM hub_events e
    JOIN hub_channels c ON c.event_id = e.id
    JOIN \`user\` u ON u.id = ?
    LEFT JOIN regattas r ON r.id = e.regatta_id
   WHERE e.removed_at IS NULL`

async function toEvents(rows: EventRow[]): Promise<HubEvent[]> {
  const regattas = await summariesByIds(rows.flatMap((r) => r.regatta_id ?? []))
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
    everyone: !!e.everyone,
    rosterCount: e.roster_count,
    going: !!e.going,
  }))
}

/** The team's events that touch these dates, in order. Either end can be open. */
export async function hubEvents(teamId: number, userId: string, from: string | null, to: string | null): Promise<HubEvent[]> {
  const rows = await query<EventRow>(
    `${EVENTS} AND e.team_id = ?
       ${from ? 'AND COALESCE(e.end_date, r.end_date) >= ?' : ''}
       ${to ? 'AND COALESCE(e.start_date, r.start_date) <= ?' : ''}
     ORDER BY start_date, e.start_time IS NOT NULL, e.start_time, title`,
    [userId, teamId, ...(from ? [from] : []), ...(to ? [to] : [])],
  )
  return toEvents(rows)
}

export async function hubEvent(teamId: number, eventId: number, userId: string, people: HubPerson[]): Promise<HubEventDetails> {
  const row = await queryOne<EventRow>(`${EVENTS} AND e.team_id = ? AND e.id = ?`, [userId, teamId, eventId])
  if (!row) notFound('Event')
  const [[event], roster] = await Promise.all([toEvents([row]), row.everyone ? [] : listedPeople('hub_event_roster', row.id, people)])
  return { ...event!, notes: row.notes, roster, channelId: row.channel_id, canChat: !!row.can_chat }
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
      WHERE e.team_id = ? AND NOT EXISTS(SELECT 1 FROM hub_channels c WHERE c.event_id = e.id)`,
    [teamId],
  )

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
        `INSERT INTO hub_events (team_id, kind, title, start_date, end_date, start_time, end_time, location, notes, everyone, created_by)
         VALUES (?)`,
        [
          [
            teamId, input.kind, input.title, date, addDays(date, days), input.startTime, input.endTime, input.location, input.notes,
            input.everyone, userId,
          ],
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
  const { startTime, endTime, location, notes, everyone } = input
  const own = 'title' in input ? { kind: input.kind, title: input.title, start_date: input.startDate, end_date: input.endDate } : {}
  await withTransaction(async (conn) => {
    await connExec(conn, 'UPDATE hub_events SET ? WHERE id = ?', [
      { ...own, start_time: startTime, end_time: endTime, location, notes, everyone },
      eventId,
    ])
    await setPeople(conn, 'hub_event_roster', [eventId], roster)
  })
}

/** Delete an event with its chat. A regatta is only hidden, so it isn't added by itself again and can be put back. */
export async function removeEvent(eventId: number, isRegatta: boolean) {
  await query(isRegatta ? 'UPDATE hub_events SET removed_at = NOW() WHERE id = ?' : 'DELETE FROM hub_events WHERE id = ?', [eventId])
}

// ---------------------------------------------------------------- regattas

function insertRegattas(teamId: number, regattaIds: number[]) {
  return withTransaction(async (conn) => {
    await connExec(conn, 'INSERT IGNORE INTO hub_events (team_id, regatta_id, kind) VALUES ?', [regattaIds.map((id) => [teamId, id, 'regatta'])])
    await addChannels(conn, teamId)
  })
}

/** Add the regattas the team hosts or is entered in, from the latest season on, that aren't events yet. */
export async function addTeamRegattas(teamId: number) {
  const missing = await query<{ id: number }>(
    `SELECT r.id FROM regattas r
      WHERE r.end_date >= COALESCE((SELECT MAX(start_date) FROM seasons WHERE start_date <= CURRENT_DATE()), CURRENT_DATE())
        AND (EXISTS(SELECT 1 FROM regatta_hosts h WHERE h.regatta_id = r.id AND h.team_id = ?)
             OR EXISTS(SELECT 1 FROM entries n WHERE n.regatta_id = r.id AND n.team_id = ?))
        AND NOT EXISTS(SELECT 1 FROM hub_events e WHERE e.regatta_id = r.id AND e.team_id = ?)`,
    [teamId, teamId, teamId],
  )
  if (missing.length) await insertRegattas(teamId, missing.map((r) => r.id))
}

/** Coming regattas that aren't on the team's calendar, soonest first. */
export function regattaOptions(teamId: number, today: string): Promise<HubRegattaOption[]> {
  return query<HubRegattaOption>(
    `SELECT r.id, r.name, r.start_date AS startDate, r.end_date AS endDate
       FROM regattas r
      WHERE r.end_date >= ?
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
