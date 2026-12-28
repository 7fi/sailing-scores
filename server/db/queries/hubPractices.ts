/** Practices in the team hub: who says they're going, and the skipper/crew pairs managers put people in. */
import type { HubPerson, RsvpAnswer } from '../../../shared/types/hub'
import { movePerson, type Pair, type PairSeat } from '../../../shared/utils/pairs'
import { addDays } from '../../../shared/utils/weekend'
import type { HubPairMoveInput } from '../../../shared/validation/schemas'
import { NUDGES } from '../../notifications/rules'
import { connQuery, exec, query, queryOne, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { isCoach, isListed, isMember, isOnRoster, LIST_ROW, LIST_ROW_JOINS, listedPeople, personFinder, type ListRow } from './hub'

/** How far ahead an unanswered practice counts towards the number on the Events tab. */
export const REMIND_DAYS = 7

// ---------------------------------------------------------------- who's going

/** What people answered, by user id. Includes anyone who has since come off the roster, but not coaches who count as going without a word. */
export async function eventAnswers(eventId: number, conn?: Conn): Promise<Map<string, RsvpAnswer>> {
  const sql = 'SELECT user_id, answer FROM hub_rsvps WHERE event_id = ?'
  type Row = { user_id: string; answer: RsvpAnswer }
  const rows = await (conn ? connQuery<Row>(conn, sql, [eventId]) : query<Row>(sql, [eventId]))
  return new Map(rows.map((r) => [r.user_id, r.answer]))
}

/** How many people on each event's roster are going, or might be. */
export async function answerCounts(eventIds: number[]): Promise<Map<number, { going: number; maybe: number }>> {
  if (!eventIds.length) return new Map()
  const rows = await query<{ id: number; going: number; maybe: number }>(
    `SELECT e.id, COUNT(IF(a.answer = 'going', 1, NULL)) AS going, COUNT(IF(a.answer = 'maybe', 1, NULL)) AS maybe
       FROM (SELECT event_id, user_id, answer FROM hub_rsvps WHERE event_id IN (?)
             UNION ALL
             SELECT c.id, m.user_id, 'going' FROM hub_events c JOIN team_managers m ON m.team_id = c.team_id AND m.role = 'coach'
              WHERE c.id IN (?) AND NOT EXISTS(SELECT 1 FROM hub_rsvps x WHERE x.event_id = c.id AND x.user_id = m.user_id)) a
       JOIN hub_events e ON e.id = a.event_id
      WHERE a.answer <> 'not_going'
        AND IF(e.everyone, ${isMember('e.team_id', 'a.user_id')}, ${isListed('hub_event_roster', 'e.id', 'a.user_id')})
      GROUP BY e.id`,
    [eventIds, eventIds],
  )
  return new Map(rows.map((r) => [r.id, r]))
}

/** How many practices in the next week this member of the team still has to answer. */
export async function practicesToAnswer(teamId: number, userId: string, today: string): Promise<number> {
  const row = await queryOne<{ n: number }>(
    `SELECT COUNT(*) AS n FROM hub_events e JOIN \`user\` u ON u.id = ?
      WHERE e.team_id = ? AND e.asks_rsvp AND e.removed_at IS NULL AND e.end_date >= ? AND e.start_date <= ?
        AND ${isOnRoster('e', 'u.id')} AND NOT ${isCoach('e.team_id', 'u.id')}
        AND NOT EXISTS(SELECT 1 FROM hub_rsvps a WHERE a.event_id = e.id AND a.user_id = u.id)`,
    [userId, teamId, today, addDays(today, REMIND_DAYS)],
  )
  return row!.n
}

/**
 * Practices from one day to another that people with an account haven't answered, and how many. Not ones they've been
 * reminded about since `since`, or as often as they may be: there's nothing more to do about those.
 */
export function practicesUnanswered(teamId: number, from: string, to: string, since: Date) {
  return query<{ eventId: number; title: string; date: string; startTime: string | null; waiting: number }>(
    `SELECT e.id AS eventId, e.title, e.start_date AS date, e.start_time AS startTime, COUNT(*) AS waiting
       FROM hub_events e
       JOIN (SELECT user_id FROM team_managers WHERE team_id = ?
             UNION SELECT user_id FROM sailors WHERE team_id = ? AND user_id IS NOT NULL) p
      WHERE e.team_id = ? AND e.asks_rsvp AND e.removed_at IS NULL AND e.start_date BETWEEN ? AND ?
        AND ${isMember('e.team_id', 'p.user_id')} AND ${isOnRoster('e', 'p.user_id')} AND NOT ${isCoach('e.team_id', 'p.user_id')}
        AND NOT EXISTS(SELECT 1 FROM hub_rsvps a WHERE a.event_id = e.id AND a.user_id = p.user_id)
        AND NOT EXISTS(SELECT 1 FROM hub_reminders n WHERE n.event_id = e.id AND n.sent_at > ?)
        AND (SELECT COUNT(*) FROM hub_reminders n WHERE n.event_id = e.id) < ?
      GROUP BY e.id ORDER BY e.start_date, e.start_time`,
    [teamId, teamId, teamId, from, to, since, NUDGES.most],
  )
}

/** Save whether a member of the team is going. They can change it until the practice is over. */
export async function answerPractice(teamId: number, eventId: number, userId: string, answer: RsvpAnswer, today: string) {
  const event = await queryOne<{ asks_rsvp: 0 | 1; end_date: string; on_roster: 0 | 1 }>(
    `SELECT e.asks_rsvp, e.end_date, ${isOnRoster('e', 'u.id')} AS on_roster
       FROM hub_events e JOIN \`user\` u ON u.id = ?
      WHERE e.id = ? AND e.team_id = ? AND e.removed_at IS NULL`,
    [userId, eventId, teamId],
  )
  if (!event) notFound('Event')
  if (!event.asks_rsvp) fail(409, "This event doesn't ask who's going.")
  if (!event.on_roster) fail(403, "You're not on this practice's roster.")
  if (event.end_date < today) fail(409, 'This practice is over.')
  await exec('INSERT INTO hub_rsvps (event_id, user_id, answer) VALUES (?, ?, ?) AS new ON DUPLICATE KEY UPDATE answer = new.answer', [
    eventId, userId, answer,
  ])
}

// ---------------------------------------------------------------- pairs

/** An event's pairs, in order. Pass `conn` inside a transaction. */
export async function eventPairs(eventId: number, people: HubPerson[], conn?: Conn): Promise<Pair<HubPerson>[]> {
  const sql = `SELECT l.pair, l.seat, ${LIST_ROW} FROM hub_pairs l ${LIST_ROW_JOINS} WHERE l.event_id = ? ORDER BY l.pair`
  type Row = ListRow & { pair: number; seat: PairSeat }
  const rows = await (conn ? connQuery<Row>(conn, sql, [eventId]) : query<Row>(sql, [eventId]))
  const find = personFinder(people)
  const pairs = new Map<number, Pair<HubPerson>>()
  for (const r of rows) {
    const pair = pairs.get(r.pair) ?? { id: r.pair, skipper: null, crew: null }
    pair[r.seat] = find(r)
    pairs.set(r.pair, pair)
  }
  return [...pairs.values()]
}

async function savePairs(conn: Conn, eventId: number, pairs: Pair<HubPerson>[]) {
  await connQuery(conn, 'DELETE FROM hub_pairs WHERE event_id = ?', [eventId])
  const rows = pairs.flatMap((pair) =>
    (['skipper', 'crew'] as const).flatMap((seat) => {
      const p = pair[seat]
      return p ? [[eventId, pair.id, seat, p.sailorId, p.sailorId ? null : p.userId]] : []
    }),
  )
  if (rows.length) await connQuery(conn, 'INSERT INTO hub_pairs (event_id, pair, seat, sailor_id, user_id) VALUES ?', [rows])
}

/** Take everyone who isn't on the roster any more out of the event's pairs. */
export async function keepInPairs(conn: Conn, eventId: number, people: HubPerson[], roster: HubPerson[]) {
  const keys = new Set(roster.map((p) => p.key))
  const pairs = await eventPairs(eventId, people, conn)
  const gone = pairs.flatMap((p) => [p.skipper, p.crew]).filter((p) => p && !keys.has(p.key)) as HubPerson[]
  if (gone.length) await savePairs(conn, eventId, gone.reduce((left, p) => movePerson(left, p, null), pairs))
}

/** Move one person into, between or out of a practice's pairs. Returns the pairs as they are now. */
export async function moveInPairs(teamId: number, eventId: number, move: HubPairMoveInput, people: HubPerson[]): Promise<Pair<HubPerson>[]> {
  const [roster, answers] = await Promise.all([listedPeople('hub_event_roster', eventId, people), eventAnswers(eventId)])
  return withTransaction(async (conn) => {
    // Locked, so that managers moving people at the same moment take turns.
    const [event] = await connQuery<{ everyone: 0 | 1; asks_rsvp: 0 | 1; has_pairs: 0 | 1 }>(
      conn,
      'SELECT everyone, asks_rsvp, has_pairs FROM hub_events WHERE id = ? AND team_id = ? AND removed_at IS NULL FOR UPDATE',
      [eventId, teamId],
    )
    if (!event) notFound('Event')
    if (!event.has_pairs) fail(409, "This event doesn't use pairs.")
    const pairs = await eventPairs(eventId, people, conn)
    // Someone who has left the roster can still be taken out of their pair.
    const known = [...(event.everyone ? people : roster), ...(move.to ? [] : pairs.flatMap((p) => [p.skipper, p.crew]))]
    const person = known.find((p) => p?.key === move.person)
    if (!person) fail(422, "They're not on this practice's roster any more.")
    if (move.to && event.asks_rsvp && person.userId && answers.get(person.userId) === 'not_going') fail(409, `${person.name} said they're not going.`)
    const next = movePerson(pairs, person, move.to)
    await savePairs(conn, eventId, next)
    return next
  })
}
