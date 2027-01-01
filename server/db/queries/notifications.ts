/**
 * Notifications by email and on people's devices: what people have turned on and off, what has happened that they might want to know, and what
 * they've been told. When something counts as news is in server/notifications/rules.ts.
 *
 * Everything is looked up twice: once to find it, and again when its email is about to go out, which can be
 * the next morning. Only what still holds, for someone who may still see it, is in it.
 */
import type { Feedback, ManagerRole, NotificationKind, NotificationSettings, PushKind, TeamRecord, TeamRef, Via } from '../../../shared/types/api'
import { isEmailKind, notificationChoices } from '../../../shared/utils/notifications'
import type { PracticeNews, ResultNews, Waiting } from '../../notifications/rules'
import { connQuery, exec, getPool, query, queryOne, withTransaction } from '../../utils/db'
import { list } from '../statements'
import { isSiteAdmin } from './access'
import { listFeedback } from './feedback'
import { isCoach, isMember, isOnRoster } from './hub'
import { publishedPlaces } from './hubLineups'
import { mayDecide } from './teamRequests'

// ---------------------------------------------------------------- choices

export interface Recipient extends NotificationSettings {
  id: string
}

export async function recipients(userIds: string[]): Promise<Map<string, Recipient>> {
  const ids = [list(userIds)]
  const [users, choices, devices] = await Promise.all([
    query<{ id: string; email: string; emailVerified: 0 | 1 }>('SELECT id, email, emailVerified FROM `user` WHERE id IN (?)', ids),
    query<{ user_id: string; via: Via; kind: string; is_on: 0 | 1 }>('SELECT user_id, via, kind, is_on FROM notification_opt_outs WHERE user_id IN (?)', ids),
    query<{ userId: string }>('SELECT DISTINCT s.userId FROM push_devices d JOIN `session` s ON s.id = d.session_id WHERE s.userId IN (?)', ids),
  ])
  const chosen = Map.groupBy(choices, (c) => c.user_id)
  const withDevice = new Set(devices.map((d) => d.userId))
  return new Map(
    users.map((u) => {
      const device = withDevice.has(u.id)
      const choices = notificationChoices((chosen.get(u.id) ?? []).map((c) => ({ via: c.via, kind: c.kind, on: !!c.is_on })), device)
      return [u.id, { id: u.id, email: u.email, confirmed: !!u.emailVerified, device, choices }]
    }),
  )
}

/** Enough about a team to know what time it is there (`clockOf` in server/notifications/rules.ts). */
export interface Whereabouts {
  slug: string
  conference: string | null
}

/** The team each of these people sails for, or else manages. Not there: on no team. */
export async function teamOfEach(userIds: string[]): Promise<Map<string, Whereabouts>> {
  const rows = await query<Whereabouts & { user_id: string }>(
    `SELECT u.id AS user_id, t.slug, c.abbreviation AS conference
       FROM \`user\` u
       JOIN teams t ON t.id = COALESCE((SELECT s.team_id FROM sailors s WHERE s.user_id = u.id), (SELECT MIN(m.team_id) FROM team_managers m WHERE m.user_id = u.id))
       LEFT JOIN conferences c ON c.id = t.conference_id
      WHERE u.id IN (?)`,
    [list(userIds)],
  )
  return new Map(rows.map(({ user_id, ...team }) => [user_id, team]))
}

/** Whether someone is told about this kind of thing, and can be. */
export function wants(person: Recipient | undefined, kind: PushKind, via: Via): boolean {
  if (!person) return false
  const { email, push } = person.choices
  return via === 'push' ? person.device && push.on && push.kinds[kind] : person.confirmed && email.on && isEmailKind(kind) && email.kinds[kind]
}

/** Undefined if there's no such account. */
export async function notificationSettings(userId: string): Promise<NotificationSettings | undefined> {
  const person = (await recipients([userId])).get(userId)
  return person && { email: person.email, confirmed: person.confirmed, device: person.device, choices: person.choices }
}

export async function setNotification(userId: string, via: Via, kind: PushKind | 'all', on: boolean) {
  // From `user`, so that a link in an old email does nothing once the account is gone.
  await exec(
    'INSERT INTO notification_opt_outs (user_id, via, kind, is_on) SELECT id, ?, ?, ? FROM `user` WHERE id = ? ON DUPLICATE KEY UPDATE is_on = ?',
    [via, kind, on, userId, on],
  )
}

// ---------------------------------------------------------------- the first run

const LOCK = "LEFT(CONCAT('notifications:', DATABASE()), 64)"

/** Run `fn` unless another server is already sending from this database, in which case do nothing. */
export async function withNotificationLock(fn: () => Promise<void>) {
  const conn = await getPool().getConnection()
  let held = false
  try {
    const [row] = await connQuery<{ got: 0 | 1 | null }>(conn, `SELECT GET_LOCK(${LOCK}, 0) AS got`)
    held = !!row?.got
    if (held) await fn()
  } finally {
    // The lock ends with the connection, so if it can't be let go of, neither goes back to the pool.
    const free = !held || (await connQuery(conn, `SELECT RELEASE_LOCK(${LOCK})`).then(() => true, () => false))
    if (free) conn.release()
    else conn.destroy()
  }
}

export const hasStartedBefore = async () => !!(await queryOne("SELECT 1 FROM notification_news WHERE about = 'start'"))

// ---------------------------------------------------------------- finding what's new

/** Note regattas that have become final, and practices from `practicesFrom` on that have started asking who's coming. */
export async function noteNews({ endedSince, practicesFrom, now, silent }: { endedSince: string; practicesFrom: string; now: Date; silent: boolean }) {
  const unseen = (about: string, id: string) => `NOT EXISTS(SELECT 1 FROM notification_news n WHERE n.about = '${about}' AND n.ref_id = ${id})`
  const [regattas, practices] = await Promise.all([
    query<{ id: number }>(`SELECT r.id FROM regattas r WHERE r.status = 'final' AND r.end_date >= ? AND ${unseen('regatta', 'r.id')}`, [endedSince]),
    query<{ id: number }>(
      `SELECT e.id FROM hub_events e WHERE e.asks_rsvp AND e.removed_at IS NULL AND e.start_date >= ? AND ${unseen('practice', 'e.id')}`,
      [practicesFrom],
    ),
  ])
  const rows = [...regattas.map((r) => ['regatta', r.id, silent, now]), ...practices.map((p) => ['practice', p.id, silent, now])]
  if (rows.length) await exec('INSERT IGNORE INTO notification_news (about, ref_id, silent, seen_at) VALUES ?', [rows])
}

/** Who sailed for which team at the regattas that have become final. Takes [endedSince]. */
const SAILED = `
  SELECT DISTINCT r.id AS regatta_id, r.end_date, n.seen_at, n.silent, e.team_id, rp.sailor_id
    FROM notification_news n
    JOIN regattas r ON r.id = n.ref_id AND r.status = 'final' AND r.end_date >= ?
    JOIN entries e ON e.regatta_id = r.id
    JOIN rp_entries rp ON rp.entry_id = e.id
   WHERE n.about = 'regatta' AND NOT n.silent`

type ResultRow = { user_id: string; regatta_id: number; team_id: number; end_date: string; seen_at: Date; silent: 0 | 1; since: Date | null }
export type FoundResult = ResultNews & { userId: string; regattaId: number; teamId: number }

const toFoundResult = (r: ResultRow): FoundResult => ({
  userId: r.user_id, regattaId: r.regatta_id, teamId: r.team_id, endDate: r.end_date, seenAt: r.seen_at, silent: !!r.silent, since: r.since,
})

/** Regattas that sailors linked to an account were in. */
export async function ownResults(endedSince: string): Promise<FoundResult[]> {
  const rows = await query<ResultRow>(
    `SELECT s.user_id, x.regatta_id, x.team_id, x.end_date, x.seen_at, x.silent,
            (SELECT MAX(c.decided_at) FROM sailor_claims c WHERE c.user_id = s.user_id AND c.status = 'approved') AS since
       FROM (${SAILED}) x JOIN sailors s ON s.id = x.sailor_id
      WHERE s.user_id IS NOT NULL`,
    [endedSince],
  )
  return rows.map(toFoundResult)
}

/** The same for sailors someone follows, one for each team. */
export async function followedResults(endedSince: string): Promise<FoundResult[]> {
  const rows = await query<ResultRow>(
    `SELECT f.follower_id AS user_id, x.regatta_id, x.team_id, x.end_date, x.seen_at, x.silent, MIN(f.created_at) AS since
       FROM (${SAILED}) x JOIN follows f ON f.sailor_id = x.sailor_id
      GROUP BY f.follower_id, x.regatta_id, x.team_id, x.end_date, x.seen_at, x.silent`,
    [endedSince],
  )
  return rows.map(toFoundResult)
}

/** SQL: the team `t` of event `e`, and its conference `c`. */
const WHERE_TEAM = 'JOIN teams t ON t.id = e.team_id LEFT JOIN conferences c ON c.id = t.conference_id'

/** Whether practice `e` is waiting for an answer from `user`, who is on its team. Coaches count as going without one. */
const awaitsAnswer = (user: string) => `(e.asks_rsvp AND ${isOnRoster('e', user)} AND NOT ${isCoach('e.team_id', user)}
  AND NOT EXISTS(SELECT 1 FROM hub_rsvps a WHERE a.event_id = e.id AND a.user_id = ${user}))`

export type FoundPractice = PracticeNews & { userId: string; eventId: number; team: Whereabouts }

/** Coming practices with people who haven't answered: those between two dates, and later ones that may have only just asked them. */
export async function unansweredPractices(from: string, to: string, newsSince: Date): Promise<FoundPractice[]> {
  const rows = await query<{
    user_id: string; event_id: number; start_date: string; start_time: string | null; seen_at: Date; silent: 0 | 1; added_at: Date | null; nudged_at: Date | null
    slug: string; conference: string | null
  }>(
    `SELECT p.user_id, e.id AS event_id, e.start_date, e.start_time, n.seen_at, n.silent, t.slug, c.abbreviation AS conference,
            (SELECT MAX(l.added_at) FROM hub_event_roster l LEFT JOIN sailors ls ON ls.id = l.sailor_id
              WHERE l.event_id = e.id AND (l.user_id = p.user_id OR ls.user_id = p.user_id)) AS added_at,
            -- One that's still waiting to go out counts as sent now.
            (SELECT MAX(COALESCE(x.sent_at, UTC_TIMESTAMP())) FROM notifications x
              WHERE x.user_id = p.user_id AND x.kind = 'practices' AND x.thing LIKE CONCAT('event:', e.id, ':nudge:%') AND x.status IN ('waiting', 'sent')) AS nudged_at
       FROM hub_events e
       JOIN team_hubs h ON h.team_id = e.team_id AND h.enabled
       ${WHERE_TEAM}
       JOIN notification_news n ON n.about = 'practice' AND n.ref_id = e.id
       JOIN (SELECT team_id, user_id FROM team_managers
             UNION SELECT team_id, user_id FROM sailors WHERE user_id IS NOT NULL) p ON p.team_id = e.team_id
      WHERE e.removed_at IS NULL AND e.start_date >= ?
        AND (e.start_date <= ? OR n.seen_at >= ? OR EXISTS(SELECT 1 FROM hub_event_roster r WHERE r.event_id = e.id AND r.added_at >= ?))
        AND ${isMember('e.team_id', 'p.user_id')} AND ${awaitsAnswer('p.user_id')}`,
    [from, to, newsSince, newsSince],
  )
  return rows.map((r) => ({
    userId: r.user_id, eventId: r.event_id, startDate: r.start_date, startTime: r.start_time, seenAt: r.seen_at, silent: !!r.silent, addedAt: r.added_at,
    nudgedAt: r.nudged_at, team: { slug: r.slug, conference: r.conference },
  }))
}

/** People put on the rosters of events that end on `from` or later. `asked`: it's a practice they have to answer, so they'll be told about it that way. */
export async function rosterPlaces(from: string, newsSince: Date): Promise<{ userId: string; eventId: number; endDate: string; team: Whereabouts; asked: boolean }[]> {
  const rows = await query<Whereabouts & { user_id: string; event_id: number; end_date: string; asked: 0 | 1 }>(
    `SELECT DISTINCT u.id AS user_id, e.id AS event_id, COALESCE(e.end_date, r.end_date) AS end_date, t.slug, c.abbreviation AS conference, e.asks_rsvp AND NOT ${isCoach('e.team_id', 'u.id')} AS asked
       FROM hub_event_roster l
       LEFT JOIN sailors s ON s.id = l.sailor_id
       JOIN \`user\` u ON u.id = COALESCE(l.user_id, s.user_id)
       JOIN hub_events e ON e.id = l.event_id
       JOIN team_hubs h ON h.team_id = e.team_id AND h.enabled
       ${WHERE_TEAM}
       LEFT JOIN regattas r ON r.id = e.regatta_id
      WHERE l.added_at >= ? AND NOT e.everyone AND NOT e.planning AND e.removed_at IS NULL AND COALESCE(e.end_date, r.end_date) >= ?
        -- Whoever made the event knows who they put on it.
        AND NOT (e.created_by <=> u.id) AND ${isMember('e.team_id', 'u.id')}`,
    [newsSince, from],
  )
  return rows.map((r) => ({ userId: r.user_id, eventId: r.event_id, endDate: r.end_date, team: { slug: r.slug, conference: r.conference }, asked: !!r.asked }))
}

/** Claims decided, for whoever made them, and claims waiting, for the managers of the sailor's team. */
export async function claimNews(newsSince: Date): Promise<{ userId: string; claimId: number; toReview: boolean }[]> {
  const rows = await query<{ user_id: string; claim_id: number; to_review: 0 | 1 }>(
    `SELECT c.user_id, c.id AS claim_id, 0 AS to_review FROM sailor_claims c
      WHERE c.status <> 'pending' AND c.decided_at >= ? AND NOT (c.decided_by <=> c.user_id)
     UNION ALL
     SELECT m.user_id, c.id, 1 FROM sailor_claims c
       JOIN sailors s ON s.id = c.sailor_id
       JOIN team_managers m ON m.team_id = s.team_id
      WHERE c.status = 'pending' AND c.created_at >= ? AND m.user_id <> c.user_id`,
    [newsSince, newsSince],
  )
  return rows.map((r) => ({ userId: r.user_id, claimId: r.claim_id, toReview: !!r.to_review }))
}

export interface Finding {
  userId: string
  via: Via
  kind: NotificationKind
  thing: string
  /** False to only note that it happened, so it isn't found again. */
  tell: boolean
}

/**
 * Save what was found, leaving alone what was found before. `first` also marks notifications as started, in the
 * same transaction, so that nothing from before can be taken for news if the first run is cut off.
 */
export function saveFindings(findings: Finding[], now: Date, first: boolean) {
  return withTransaction(async (conn) => {
    for (let i = 0; i < findings.length; i += 1000) {
      await connQuery(conn, 'INSERT IGNORE INTO notifications (user_id, via, kind, thing, status, found_at) VALUES ?', [
        findings.slice(i, i + 1000).map((f) => [f.userId, f.via, f.kind, f.thing, f.tell ? 'waiting' : 'skipped', now]),
      ])
    }
    if (first) await connQuery(conn, "INSERT INTO notification_news (about, ref_id, silent, seen_at) VALUES ('start', 0, TRUE, ?)", [now])
  })
}

// ---------------------------------------------------------------- sending

/** Everything waiting to go out, by person, kind and way. */
export async function waitingNotifications(): Promise<Waiting[][]> {
  const rows = await query<{
    user_id: string; via: Via; kind: NotificationKind; thing: string; found_at: Date
    batch: string | null; attempts: number; first_try_at: Date | null; try_after: Date | null
  }>(
    `SELECT user_id, via, kind, thing, found_at, batch, attempts, first_try_at, try_after
       FROM notifications WHERE status = 'waiting' ORDER BY found_at, user_id, kind, thing`,
  )
  const waiting = rows.map((r): Waiting => ({
    userId: r.user_id, via: r.via, kind: r.kind, thing: r.thing, foundAt: r.found_at, batch: r.batch, attempts: r.attempts, firstTryAt: r.first_try_at, tryAfter: r.try_after,
  }))
  return [...Map.groupBy(waiting, (w) => `${w.via}/${w.kind}/${w.userId}`).values()]
}

type Same = Pick<Waiting, 'userId' | 'via' | 'kind'>

/** Before each try, so that a crash halfway leaves it known. False if its rows aren't as they were read. */
export async function startTry({ userId, via, kind }: Same, things: string[], { batch, attempts, now, tryAfter }: { batch: string; attempts: number; now: Date; tryAfter: Date }) {
  const { affectedRows } = await exec(
    `UPDATE notifications SET batch = ?, attempts = ?, first_try_at = COALESCE(first_try_at, ?), try_after = ?
      WHERE user_id = ? AND via = ? AND kind = ? AND thing IN (?) AND status = 'waiting' AND attempts = ?`,
    [batch, attempts, now, tryAfter, userId, via, kind, things, attempts - 1],
  )
  return affectedRows === things.length
}

/** Close these for good. */
export async function finish({ userId, via, kind }: Same, things: string[], status: 'sent' | 'skipped' | 'failed', error: string | null = null) {
  if (!things.length) return
  await exec(
    `UPDATE notifications SET status = ?, sent_at = IF(status = 'sent', UTC_TIMESTAMP(), NULL), error = ?
      WHERE user_id = ? AND via = ? AND kind = ? AND thing IN (?) AND status = 'waiting'`,
    [status, error?.slice(0, 255) ?? null, userId, via, kind, things],
  )
}

/** Take back a first try that certainly didn't go out. */
export async function untry({ userId, via, kind }: Same, things: string[], error: string) {
  await exec(
    'UPDATE notifications SET batch = NULL, attempts = 0, first_try_at = NULL, try_after = NULL, error = ? WHERE user_id = ? AND via = ? AND kind = ? AND thing IN (?)',
    [error.slice(0, 255), userId, via, kind, things],
  )
}

export async function noteError({ userId, via, kind }: Same, things: string[], error: string) {
  await exec('UPDATE notifications SET error = ? WHERE user_id = ? AND via = ? AND kind = ? AND thing IN (?)', [error.slice(0, 255), userId, via, kind, things])
}

/** Forget things that stopped being true before anyone was told, so that they can be news again: a regatta reopened, a place on a roster lost. */
export async function forget({ userId, via, kind }: Same, things: string[]) {
  if (!things.length) return
  await exec("DELETE FROM notifications WHERE user_id = ? AND via = ? AND kind = ? AND thing IN (?) AND status = 'waiting' AND attempts = 0", [userId, via, kind, things])
  // One that has been tried may have arrived, so it stays.
  await finish({ userId, via, kind }, things, 'skipped', 'No longer true when it was tried again.')
}

// ---------------------------------------------------------------- what they say

export interface ResultFact {
  regattaId: number
  regatta: string
  season: string
  slug: string
  startDate: string
  endDate: string
  teamId: number
  school: string
  entryName: string
  singlehanded: boolean
  /** How many boats were in it. */
  of: number
  position: number | null
  /** Team racing: races won and lost. */
  record: TeamRecord | null
  /** The divisions these sailors were in, unless there's only one. */
  divisions: { division: string; position: number }[]
  sailors: string[]
}

/** How the teams of a user's own sailor, or the sailors they follow, did at these regattas, best placed first. */
export async function resultFacts(whose: 'own' | 'followed', userId: string, regattaIds: number[]): Promise<ResultFact[]> {
  const mine = whose === 'own' ? 's.user_id = ?' : 's.id IN (SELECT f.sailor_id FROM follows f WHERE f.follower_id = ?)'
  const rows = await query<{
    entry_id: number; regatta_id: number; regatta: string; season: string; slug: string; start_date: string; end_date: string; scoring: string
    division_count: number; singlehanded: 0 | 1; entry_count: number; team_id: number; school_name: string; entry_name: string
    position: number | null; wins: number | null; losses: number | null; ties: number | null; sailor: string; divisions: string
  }>(
    `SELECT e.id AS entry_id, r.id AS regatta_id, r.name AS regatta, se.slug AS season, r.slug, r.start_date, r.end_date, r.scoring,
            r.division_count, r.singlehanded, r.entry_count, e.team_id, t.school_name, e.name AS entry_name, er.position, er.wins, er.losses, er.ties,
            CONCAT(s.first_name, ' ', s.last_name) AS sailor,
            (SELECT GROUP_CONCAT(DISTINCT x.division) FROM rp_entries rp JOIN races x ON x.id = rp.race_id
              WHERE rp.entry_id = e.id AND rp.sailor_id = s.id) AS divisions
       FROM regattas r
       JOIN seasons se ON se.id = r.season_id
       JOIN entries e ON e.regatta_id = r.id
       JOIN teams t ON t.id = e.team_id
       JOIN sailors s ON EXISTS(SELECT 1 FROM rp_entries rp WHERE rp.entry_id = e.id AND rp.sailor_id = s.id)
       LEFT JOIN entry_results er ON er.entry_id = e.id
      WHERE r.id IN (?) AND r.status = 'final' AND ${mine}
      ORDER BY r.end_date, r.name, er.position IS NULL, er.position, sailor`,
    [list(regattaIds), userId],
  )
  const places = await query<{ entry_id: number; division: string; position: number }>(
    'SELECT entry_id, division, position FROM entry_division_results WHERE entry_id IN (?) ORDER BY division',
    [list(rows.map((r) => r.entry_id))],
  )
  return [...Map.groupBy(rows, (r) => r.entry_id).values()].map((aboard) => {
    const r = aboard[0]!
    const sailed = new Set(aboard.flatMap((a) => a.divisions.split(',')))
    return {
      regattaId: r.regatta_id, regatta: r.regatta, season: r.season, slug: r.slug, startDate: r.start_date, endDate: r.end_date,
      teamId: r.team_id, school: r.school_name, entryName: r.entry_name, singlehanded: !!r.singlehanded, of: r.entry_count, position: r.position,
      record: r.wins == null ? null : { wins: r.wins, losses: r.losses!, ties: r.ties! },
      divisions: r.scoring === 'team' || r.division_count < 2 ? [] : places.filter((p) => p.entry_id === r.entry_id && sailed.has(p.division)),
      sailors: [...new Set(aboard.map((a) => a.sailor))],
    }
  })
}

export interface EventFact {
  id: number
  title: string
  startDate: string
  endDate: string
  startTime: string | null
  endTime: string | null
  location: string | null
  team: { slug: string; schoolName: string; conference: string | null }
}

export interface PlaceFact extends EventFact {
  /** "A skipper": their place in the regatta's published lineup. */
  place: string | null
  /** They're on the roster. If not, they were taken out of the lineup. */
  listed: boolean
}

/** What these events' rosters and published lineups say about a user, in order. Only events of a hub they can open now. */
export async function placeFacts(userId: string, eventIds: number[]): Promise<PlaceFact[]> {
  const [all, listed, places] = await Promise.all([eventFacts('all', userId, eventIds), eventFacts('rosters', userId, eventIds), publishedPlaces(userId, eventIds)])
  return all.map((e) => {
    const place = places.find((p) => p.eventId === e.id)?.place ?? null
    return { ...e, place, listed: !!place || listed.some((l) => l.id === e.id) }
  })
}

/**
 * Of these hub events, the ones to tell this user about, in order: practices still waiting for their answer,
 * events with them on a roster of chosen people, or all. Only those of a hub they can open now.
 */
export async function eventFacts(kind: 'practices' | 'rosters' | 'all', userId: string, eventIds: number[]): Promise<EventFact[]> {
  const about = { practices: `AND ${awaitsAnswer('u.id')}`, rosters: `AND NOT e.everyone AND ${isOnRoster('e', 'u.id')}`, all: '' }
  const rows = await query<{
    id: number; title: string; start_date: string; end_date: string; start_time: string | null; end_time: string | null
    location: string | null; team_slug: string; school_name: string; conference: string | null
  }>(
    `SELECT e.id, COALESCE(e.title, r.name) AS title, COALESCE(e.start_date, r.start_date) AS start_date,
            COALESCE(e.end_date, r.end_date) AS end_date, e.start_time, e.end_time, e.location, t.slug AS team_slug, t.school_name, c.abbreviation AS conference
       FROM hub_events e
       JOIN team_hubs h ON h.team_id = e.team_id AND h.enabled
       ${WHERE_TEAM}
       JOIN \`user\` u ON u.id = ?
       LEFT JOIN regattas r ON r.id = e.regatta_id
      WHERE e.id IN (?) AND e.removed_at IS NULL AND ${isMember('e.team_id', 'u.id')} ${about[kind]}
      ORDER BY start_date, e.start_time, title`,
    [userId, list(eventIds)],
  )
  return rows.map((e) => ({
    id: e.id, title: e.title, startDate: e.start_date, endDate: e.end_date, startTime: e.start_time?.slice(0, 5) ?? null, endTime: e.end_time?.slice(0, 5) ?? null,
    location: e.location, team: { slug: e.team_slug, schoolName: e.school_name, conference: e.conference },
  }))
}

/** Requests to manage a team that were decided, for whoever made them, and ones waiting, for everyone who can decide them. */
export async function requestNews(newsSince: Date): Promise<{ userId: string; requestId: number; toReview: boolean }[]> {
  const rows = await query<{ user_id: string; request_id: number; to_review: 0 | 1 }>(
    `SELECT q.user_id, q.id AS request_id, 0 AS to_review FROM team_requests q
      WHERE q.status IN ('approved', 'rejected') AND q.decided_at >= ? AND NOT (q.decided_by <=> q.user_id)
     UNION
     SELECT u.id, q.id, 1 FROM team_requests q
       JOIN \`user\` u ON u.id <> q.user_id AND (${mayDecide('u.id')})
      WHERE q.status = 'pending' AND q.created_at >= ?`,
    [newsSince, newsSince],
  )
  return rows.map((r) => ({ userId: r.user_id, requestId: r.request_id, toReview: !!r.to_review }))
}

export interface RequestFact {
  id: number
  /** Their own request, which has been decided, or null for one waiting for them. */
  outcome: 'approved' | 'rejected' | null
  team: TeamRef
  /** What they asked to be, or were made. */
  role: ManagerRole
  note: string
  by: { name: string; email: string }
}

/** Of these requests, the user's own that have been decided and the ones they can decide. */
export async function requestFacts(userId: string, requestIds: number[]): Promise<RequestFact[]> {
  const rows = await query<{
    id: number; status: 'pending' | 'approved' | 'rejected'; slug: string; school_name: string; role: ManagerRole; note: string; name: string; email: string
  }>(
    `SELECT q.id, q.status, t.slug, t.school_name, COALESCE(m.role, q.role) AS role, q.note, u.name, u.email
       FROM team_requests q JOIN teams t ON t.id = q.team_id JOIN \`user\` u ON u.id = q.user_id
       LEFT JOIN team_managers m ON m.team_id = q.team_id AND m.user_id = q.user_id
      WHERE q.id IN (?) AND q.status <> 'withdrawn' AND (q.status <> 'approved' OR m.user_id IS NOT NULL) AND IF(q.status = 'pending', ${mayDecide('?')}, q.user_id = ?)
      ORDER BY q.created_at, q.id`,
    [list(requestIds), userId, userId, userId],
  )
  return rows.map((q) => ({
    id: q.id, outcome: q.status === 'pending' ? null : q.status, team: { slug: q.slug, schoolName: q.school_name }, role: q.role, note: q.note,
    by: { name: q.name, email: q.email },
  }))
}

export interface ClaimFact {
  id: number
  /** Their own claim, which has been decided, or null for one waiting for them. */
  outcome: 'approved' | 'rejected' | null
  sailor: { slug: string; name: string; gradYear: number | null; school: string | null }
  by: { name: string; email: string }
}

/** Of these claims, the user's own that have been decided and the ones they can decide. */
export async function claimFacts(userId: string, claimIds: number[]): Promise<ClaimFact[]> {
  const rows = await query<{
    id: number; status: 'pending' | 'approved' | 'rejected'; slug: string; sailor: string; grad_year: number | null; school_name: string | null; name: string; email: string
  }>(
    `SELECT c.id, c.status, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS sailor, s.grad_year, t.school_name, u.name, u.email
       FROM sailor_claims c
       JOIN sailors s ON s.id = c.sailor_id
       JOIN \`user\` u ON u.id = c.user_id
       LEFT JOIN teams t ON t.id = s.team_id
      WHERE c.id IN (?)
        AND IF(c.status = 'pending', EXISTS(SELECT 1 FROM team_managers m WHERE m.team_id = s.team_id AND m.user_id = ?), c.user_id = ?)
      ORDER BY c.created_at, c.id`,
    [list(claimIds), userId, userId],
  )
  return rows.map((c) => ({
    id: c.id,
    outcome: c.status === 'pending' ? null : c.status,
    sailor: { slug: c.slug, name: c.sailor, gradYear: c.grad_year, school: c.school_name },
    by: { name: c.name, email: c.email },
  }))
}

/** Messages from the contact page that are waiting, for every site admin. */
export const feedbackNews = (newsSince: Date) =>
  query<{ userId: string; feedbackId: number }>(
    'SELECT a.user_id AS userId, f.id AS feedbackId FROM feedback f JOIN site_admins a WHERE f.done_at IS NULL AND f.created_at >= ?',
    [newsSince],
  )

export type FeedbackFact = Pick<Feedback, 'id' | 'kind' | 'message' | 'email' | 'page' | 'from'>

/** Of these messages, the ones still waiting, for someone who is a site admin. */
export async function feedbackFacts(userId: string, ids: number[]): Promise<FeedbackFact[]> {
  if (!(await isSiteAdmin(userId))) return []
  return (await listFeedback(false)).filter((f) => ids.includes(f.id))
}
