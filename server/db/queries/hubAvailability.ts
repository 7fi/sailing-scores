/**
 * Which weekends a team's sailors can and can't make. They're only asked about weekends with a regatta the team may go to.
 * The answers and reasons are for the team's managers and the sailor: nothing here may reach a teammate.
 */
import type { HubPerson } from '../../../shared/types/hub'
import type { HubWeekends, LineupAnswer } from '../../../shared/types/lineup'
import { answerFor, weekendsOf } from '../../../shared/utils/lineup'
import { isOff } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import type { HubWeekendsInput } from '../../../shared/validation/schemas'
import { connQuery, query, withTransaction } from '../../utils/db'
import { fail } from '../../utils/http'
import { teamStandings } from './schedule'

/** Every answer about these weekends (their Saturdays), by sailor and weekend. */
export async function weekendAnswers(teamId: number, weekends: string[]): Promise<Map<number, Map<string, LineupAnswer>>> {
  const answers = new Map<number, Map<string, LineupAnswer>>()
  if (!weekends.length) return answers
  const rows = await query<{ sailor_id: number; weekend: string; free: 0 | 1; reason: string | null }>(
    'SELECT sailor_id, weekend, free, reason FROM hub_availability WHERE team_id = ? AND weekend IN (?)',
    [teamId, weekends],
  )
  for (const r of rows) answers.set(r.sailor_id, (answers.get(r.sailor_id) ?? new Map()).set(r.weekend, { free: !!r.free, reason: r.reason }))
  return answers
}

/** What each sailor has said about the days of a regatta, by sailor. Not there: they haven't said. */
export async function answersFor(teamId: number, startDate: string, endDate: string): Promise<Map<number, LineupAnswer>> {
  const weekends = weekendsOf({ startDate, endDate })
  const all = await weekendAnswers(teamId, weekends)
  return new Map([...all].flatMap(([sailorId, given]) => {
    const answer = answerFor(weekends.map((w) => given.get(w)))
    return answer ? [[sailorId, answer] as const] : []
  }))
}

interface ComingRegatta {
  eventId: number
  title: string
  startDate: string
  endDate: string
}

/** The weekends that aren't over with a regatta the team may go to, soonest first. */
async function comingWeekends(teamId: number, today: string): Promise<{ saturday: string; regattas: ComingRegatta[] }[]> {
  const events = await query<ComingRegatta & { regattaId: number }>(
    `SELECT e.id AS eventId, r.id AS regattaId, r.name AS title, r.start_date AS startDate, r.end_date AS endDate
       FROM hub_events e JOIN regattas r ON r.id = e.regatta_id
      WHERE e.team_id = ? AND e.removed_at IS NULL AND r.hidden_at IS NULL AND r.end_date >= ? AND r.status <> 'final'
      ORDER BY r.start_date, r.end_date, r.name`,
    [teamId, today],
  )
  const standings = await teamStandings(teamId, events.map((e) => e.regattaId))
  const weekends = new Map<string, ComingRegatta[]>()
  for (const { regattaId, ...regatta } of events) {
    const standing = standings.get(regattaId)
    if (standing && isOff(standing)) continue
    for (const saturday of weekendsOf(regatta)) {
      if (addDays(saturday, 1) >= today) weekends.set(saturday, [...(weekends.get(saturday) ?? []), regatta])
    }
  }
  return [...weekends].sort(([a], [b]) => a.localeCompare(b)).map(([saturday, regattas]) => ({ saturday, regattas }))
}

export async function sailorWeekends(teamId: number, person: HubPerson, today: string): Promise<HubWeekends> {
  const weekends = await comingWeekends(teamId, today)
  const given = (await weekendAnswers(teamId, weekends.map((w) => w.saturday))).get(person.sailorId!)
  return { person: { key: person.key, name: person.name }, weekends: weekends.map((w) => ({ ...w, answer: given?.get(w.saturday) ?? null })) }
}

/** How many coming weekends a sailor hasn't said anything about. */
export const weekendsToAnswer = async (teamId: number, person: HubPerson, today: string) =>
  (await sailorWeekends(teamId, person, today)).weekends.filter((w) => !w.answer).length

/** Save a sailor's answers. A manager can answer for them, so each one says what it replaces. */
export function saveWeekends(teamId: number, sailorId: number, { weekends }: HubWeekendsInput) {
  return withTransaction(async (conn) => {
    // One at a time for each sailor: rows that aren't there yet can't be locked.
    await connQuery(conn, 'SELECT id FROM sailors WHERE id = ? FOR UPDATE', [sailorId])
    const rows = await connQuery<{ weekend: string; free: 0 | 1 }>(conn, 'SELECT weekend, free FROM hub_availability WHERE team_id = ? AND sailor_id = ?', [teamId, sailorId])
    const now = new Map(rows.map((r) => [r.weekend, !!r.free]))
    if (weekends.some((w) => (now.get(w.saturday) ?? null) !== w.was)) fail(409, 'Someone else changed these answers a moment ago. They show here now: check them, then save again.')
    await connQuery(
      conn,
      `INSERT INTO hub_availability (team_id, sailor_id, weekend, free, reason) VALUES ? AS new
       ON DUPLICATE KEY UPDATE free = new.free, reason = new.reason`,
      [weekends.map((w) => [teamId, sailorId, w.saturday, w.free, w.free ? null : w.reason])],
    )
  })
}
