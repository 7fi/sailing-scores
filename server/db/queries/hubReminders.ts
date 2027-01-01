/**
 * Managers reminding the people who haven't answered a practice, on their devices and by email, as each of them chose.
 * This only puts the reminders in line: the notification job (server/notifications/) sends them, by its own rules, and drops the ones whose people have answered meanwhile.
 */
import type { HubPerson, HubReminder } from '../../../shared/types/hub'
import { goesOut, hasStarted, localTime, NUDGES, REMINDER_GAP_HOURS, things, type Clock } from '../../notifications/rules'
import { connExec, connQuery, query, withTransaction } from '../../utils/db'
import type { Via } from '../../../shared/types/api'
import { notificationsOn } from '../../utils/email'
import { fail } from '../../utils/http'
import { pushKey } from '../../utils/push'
import { list } from '../statements'
import { recipients, wants } from './notifications'

const HOUR = 60 * 60_000

interface Practice {
  id: number
  startDate: string
  startTime: string | null
}

/** Of these accounts, the ones who have been told about this practice a moment ago, or are about to be. */
async function justTold(eventId: number, userIds: string[], { now }: Clock): Promise<Set<string>> {
  const rows = await query<{ user_id: string }>(
    `SELECT DISTINCT user_id FROM notifications
      WHERE user_id IN (?) AND kind = 'practices' AND (thing = ? OR thing LIKE ?)
        AND (status = 'waiting' OR (status = 'sent' AND sent_at > ?))`,
    [list(userIds), things.event(eventId), `${things.event(eventId)}:%`, new Date(now.getTime() - REMINDER_GAP_HOURS * HOUR)],
  )
  return new Set(rows.map((r) => r.user_id))
}

const lastReminders = (eventId: number) =>
  query<{ sent_at: Date; people: number; name: string | null }>(
    'SELECT r.sent_at, r.people, u.name FROM hub_reminders r LEFT JOIN `user` u ON u.id = r.sent_by WHERE r.event_id = ? ORDER BY r.id DESC',
    [eventId],
  )

/** `unanswered`: the people on the roster who haven't answered. */
async function plan(practice: Practice, unanswered: HubPerson[], clock: Clock) {
  const accounts = unanswered.flatMap((p) => p.userId ?? [])
  const [known, just, reminders] = await Promise.all([recipients(accounts), justTold(practice.id, accounts, clock), lastReminders(practice.id)])
  const working: Via[] = [...(notificationsOn() ? (['email'] as const) : []), ...(pushKey() ? (['push'] as const) : [])]
  const ways = (p: HubPerson) => working.filter((via) => wants(known.get(p.userId!), 'practices', via))
  const gets = (p: HubPerson) => ways(p).length > 0
  const withAccount = unanswered.filter((p) => p.userId)
  const reachable = withAccount.filter((p) => gets(p) && !just.has(p.userId!))
  const names = (people: HubPerson[]) => people.map((p) => p.name)

  const [last] = reminders
  const again = last && new Date(last.sent_at.getTime() + NUDGES.gapHours * HOUR)
  const then = goesOut('practices', clock)
  const blocked: HubReminder['blocked'] = !working.length
    ? 'off'
    : hasStarted(practice, then)
      ? 'late'
      : reminders.length >= NUDGES.most
        ? 'often'
        : again && again > clock.now
          ? 'recent'
          : null
  const state: HubReminder = {
    waiting: unanswered.length,
    reachable: reachable.length,
    noAccount: names(unanswered.filter((p) => !p.userId)),
    noWay: names(withAccount.filter((p) => !gets(p))),
    justTold: names(withAccount.filter((p) => gets(p) && just.has(p.userId!))),
    last: last ? { ...localTime(last.sent_at, clock.timeZone), by: last.name, people: last.people } : null,
    goesOut: { ...localTime(then.now, clock.timeZone), morning: then.morning },
    blocked,
    again: blocked === 'recent' ? localTime(again!, clock.timeZone) : null,
  }
  return { state, reachable: reachable.map((p) => ({ userId: p.userId!, ways: ways(p) })) }
}

export const reminderState = async (practice: Practice, unanswered: HubPerson[], clock: Clock) => (await plan(practice, unanswered, clock)).state

const WHY_NOT = {
  off: "This site isn't sending notifications at the moment.",
  late: 'The practice starts before a reminder would get there.',
  often: `They've been reminded about this practice ${NUDGES.most} times, which is the most there can be.`,
  recent: 'They were reminded less than a day ago.',
}

/** Remind everyone who hasn't answered and can be told. */
export async function remind(teamId: number, practice: Practice, unanswered: HubPerson[], userId: string, clock: Clock) {
  const { state, reachable } = await plan(practice, unanswered, clock)
  if (state.blocked) fail(409, WHY_NOT[state.blocked])
  if (!reachable.length) fail(409, unanswered.length ? 'Nobody who still has to answer can be reminded.' : 'Everyone has answered.')
  // The database keeps whole seconds and rounds up, so this could look like it's from the future to the job.
  const now = new Date(Math.floor(clock.now.getTime() / 1000) * 1000)
  await withTransaction(async (conn) => {
    // Locked, so that two managers at once don't both send one.
    await connQuery(conn, 'SELECT id FROM hub_events WHERE id = ? AND team_id = ? FOR UPDATE', [practice.id, teamId])
    const sent = await connQuery<{ sent_at: Date }>(conn, 'SELECT sent_at FROM hub_reminders WHERE event_id = ?', [practice.id])
    if (sent.length >= NUDGES.most) fail(409, WHY_NOT.often)
    if (sent.some((r) => r.sent_at.getTime() + NUDGES.gapHours * HOUR > now.getTime())) fail(409, WHY_NOT.recent)
    const { insertId } = await connExec(conn, 'INSERT INTO hub_reminders SET ?', [{ event_id: practice.id, sent_by: userId, sent_at: now, people: reachable.length }])
    await connExec(conn, 'INSERT INTO notifications (user_id, via, kind, thing, status, found_at) VALUES ?', [
      reachable.flatMap((p) => p.ways.map((via) => [p.userId, via, 'practices', things.nudge(practice.id, insertId), 'waiting', now])),
    ])
  })
}
