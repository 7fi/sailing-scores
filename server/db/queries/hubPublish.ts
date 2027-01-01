/**
 * Publishing a regatta. Until the first time, everything planned for it is the managers' alone; from then on the team sees it,
 * and only changes to the lineup wait to be published. The draft becomes the lineup the whole team sees, its people go on the
 * roster, and those it's news for are put in line for an email or a notification. The notification job (server/notifications/) sends them with
 * everything else about rosters.
 */
import type { Via } from '../../../shared/types/api'
import type { HubPerson } from '../../../shared/types/hub'
import { lineupChanges } from '../../../shared/utils/lineup'
import { things, type Clock } from '../../notifications/rules'
import { connExec, connQuery, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { list } from '../statements'
import { listedPeople, setPeople } from './hub'
import { checkVersion, saveSeats, withDraft } from './hubLineups'
import { recipients, wants, type Recipient } from './notifications'

/** Something is planned for the event `e`, besides its lineup. */
const PLANNED = `(e.everyone OR e.start_time IS NOT NULL OR e.location IS NOT NULL OR e.notes IS NOT NULL
  OR EXISTS(SELECT 1 FROM hub_event_roster p WHERE p.event_id = e.id) OR EXISTS(SELECT 1 FROM hub_cars c WHERE c.event_id = e.id))`

export async function publishRegatta(teamId: number, eventId: number, version: number, userId: string, people: HubPerson[], clock: Clock) {
  const known = await recipients(people.flatMap((p) => p.userId ?? []))
  await withDraft(teamId, eventId, people, clock, async (conn, { row, draft, published }) => {
    checkVersion(row, version)
    const { added, moved, removed } = lineupChanges(published, draft)
    if (!added.length && !moved.length && !removed.length) {
      const [event] = await connQuery<{ planned: 0 | 1 }>(conn, `SELECT ${PLANNED} AS planned FROM hub_events e WHERE e.id = ?`, [eventId])
      if (!row.planning) fail(409, published.length ? 'The team already sees this lineup.' : 'Choose someone first.')
      if (!event!.planned) fail(409, 'Nothing is planned yet. Choose someone first.')
    }
    await saveSeats(conn, eventId, true, draft)
    // An empty lineup takes the old one down.
    await connExec(conn, 'UPDATE hub_lineups SET published_at = IF(?, UTC_TIMESTAMP(), NULL), published_by = ? WHERE event_id = ?', [draft.length > 0, userId, eventId])
    if (!row.everyone) {
      const out = new Set(removed.map((p) => p.key))
      const roster = await listedPeople('hub_event_roster', eventId, people, conn)
      await setPeople(conn, 'hub_event_roster', [eventId], [...new Map([...roster.filter((p) => !out.has(p.key)), ...draft.map((p) => p.person)].map((p) => [p.key, p])).values()])
    }
    // Whoever is on the roster without a place in the lineup hears of it now, however long ago they were put there.
    if (row.planning) await connExec(conn, 'UPDATE hub_event_roster SET added_at = CURRENT_TIMESTAMP WHERE event_id = ?', [eventId])
    // Its time is what tells calendars to take it up (./calendar.ts).
    await connExec(conn, 'UPDATE hub_events SET planning = FALSE, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [eventId])
    const others = (list: HubPerson[]) => list.flatMap((p) => (p.userId && p.userId !== userId ? [p.userId] : []))
    await tellPlaced(conn, eventId, version, [...others(added), ...others(moved)], known, clock)
    await tellRemoved(conn, eventId, version, others(removed), known, clock)
    // Whoever publishes it knows where they are, though the job will find them on the roster too.
    await markKnown(conn, eventId, [userId], clock)
  })
}

/** Each has its own rows. What someone doesn't get isn't put in line. */
const WAYS: Via[] = ['email', 'push']
const now = ({ now }: Clock) => new Date(Math.floor(now.getTime() / 1000) * 1000)

/** So that the job doesn't tell these people about their place on the roster as well. */
async function markKnown(conn: Conn, eventId: number, userIds: string[], clock: Clock) {
  if (!userIds.length) return
  await connExec(conn, 'INSERT IGNORE INTO notifications (user_id, via, kind, thing, status, found_at) VALUES ?', [
    userIds.flatMap((id) => WAYS.map((via) => [id, via, 'rosters', things.event(eventId), 'skipped', now(clock)])),
  ])
}

async function tell(conn: Conn, eventId: number, version: number, userIds: string[], known: Map<string, Recipient>, clock: Clock) {
  const rows = WAYS.flatMap((via) => userIds.filter((id) => wants(known.get(id), 'rosters', via)).map((id) => [id, via, 'rosters', things.lineup(eventId, version), 'waiting', now(clock)]))
  if (rows.length) await connExec(conn, 'INSERT IGNORE INTO notifications (user_id, via, kind, thing, status, found_at) VALUES ?', [rows])
}

async function tellPlaced(conn: Conn, eventId: number, version: number, userIds: string[], known: Map<string, Recipient>, clock: Clock) {
  await markKnown(conn, eventId, userIds, clock)
  await tell(conn, eventId, version, userIds, known, clock)
}

/** Someone taken out before they were told isn't. Someone who has had one is told that it no longer holds. */
async function tellRemoved(conn: Conn, eventId: number, version: number, userIds: string[], known: Map<string, Recipient>, clock: Clock) {
  const about = "user_id IN (?) AND kind = 'rosters' AND (thing = ? OR thing LIKE ?)"
  const params = [list(userIds), things.event(eventId), `${things.event(eventId)}:%`]
  await connExec(conn, `DELETE FROM notifications WHERE ${about} AND status IN ('waiting', 'skipped') AND attempts = 0`, params)
  const told = await connQuery<{ user_id: string }>(conn, `SELECT DISTINCT user_id FROM notifications WHERE ${about}`, params)
  await tell(conn, eventId, version, told.map((r) => r.user_id), known, clock)
}
