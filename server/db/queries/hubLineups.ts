/**
 * Who sails for a team at its regattas. Managers make a draft that only they see; publishing copies it for the whole team
 * (./hubPublish.ts). The draft isn't what sailed: that's the RP, which can start from it.
 */
import type { TeamRef } from '../../../shared/types/api'
import type { HubPerson } from '../../../shared/types/hub'
import type { HubLineup, HubLineupDraft, LineupSize } from '../../../shared/types/lineup'
import type { TeamStanding } from '../../../shared/types/schedule'
import { DIVISIONS, type Division } from '../../../shared/scoring/types'
import { sameLineup } from '../../../shared/utils/lastLineup'
import {
  crewsOnBoats, datesOverlap, filledSeats, MAX_CREWS, MAX_TEAMS, movePlaced, parsePlace, placeLabel, RESERVE, seatPlace, seatsOf, weekendsOf, withEveryone,
  type LineupRole, type LineupShape, type Placed,
} from '../../../shared/utils/lineup'
import { isOff } from '../../../shared/utils/schedule'
import { addDays } from '../../../shared/utils/weekend'
import type { HubLineupCopyInput, HubLineupMoveInput, HubLineupShapeInput } from '../../../shared/validation/schemas'
import { localTime, today, type Clock } from '../../notifications/rules'
import { connExec, connQuery, query, withTransaction, type Conn } from '../../utils/db'
import { notificationsOn } from '../../utils/email'
import { pushKey } from '../../utils/push'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { SCHEDULE_ONLY } from '../schedule/store'
import { list } from '../statements'
import { isManager, isMember, personFinder, type ListRow } from './hub'
import { answersFor } from './hubAvailability'
import { teamStandings } from './schedule'

/** How many earlier regattas are offered to copy from. */
const EARLIER = 8

// ---------------------------------------------------------------- a regatta's lineup

interface EventRow {
  id: number
  regatta_id: number
  title: string
  start_date: string
  end_date: string
  season: string
  hidden: 0 | 1
  hosts: 0 | 1
  planning: 0 | 1
  everyone: 0 | 1
  participant: 'coed' | 'women'
  scoring: string
  singlehanded: 0 | 1
  division_count: number
  /** Known only from the schedule, which often doesn't say how many divisions there are. */
  schedule_only: 0 | 1
  crew_count: number | null
  boats: string | null
  entries: number
  berths: number
  teams: number | null
  divisions: number | null
  crews: number | null
  version: number
  published_at: Date | null
  published_by: string | null
}

const EVENTS = `
  SELECT e.id, e.regatta_id, r.name AS title, r.start_date, r.end_date, se.slug AS season, r.hidden_at IS NOT NULL AS hidden,
         EXISTS(SELECT 1 FROM regatta_hosts h WHERE h.regatta_id = r.id AND h.team_id = e.team_id) AS hosts, e.planning, e.everyone, r.participant, r.scoring, r.singlehanded, r.division_count,
         ${SCHEDULE_ONLY} AS schedule_only, b.crew_count, rs.boats,
         (SELECT COUNT(*) FROM entries n WHERE n.regatta_id = r.id AND n.team_id = e.team_id) AS entries,
         (SELECT COUNT(*) FROM regatta_schedule_teams st WHERE st.regatta_id = r.id AND st.team_id = e.team_id AND st.status = 'scheduled') AS berths,
         l.teams, l.divisions, l.crews, COALESCE(l.version, 0) AS version, l.published_at, p.name AS published_by
    FROM hub_events e
    JOIN regattas r ON r.id = e.regatta_id
    JOIN seasons se ON se.id = r.season_id
    LEFT JOIN boat_classes b ON b.id = r.boat_class_id
    LEFT JOIN regatta_schedules rs ON rs.regatta_id = r.id
    LEFT JOIN hub_lineups l ON l.event_id = e.id
    LEFT JOIN \`user\` p ON p.id = l.published_by`

const boatCrews = () => query<{ name: string; crews: number }>('SELECT name, crew_count AS crews FROM boat_classes')

/** A regatta's seats, from what's known about it and otherwise what a manager said, and what they can say. */
function shapeOf(row: EventRow, classes: { name: string; crews: number }[]): { shape: LineupShape; adjustable: HubLineupDraft['adjustable'] } {
  const racing = row.singlehanded ? 'singlehanded' : row.scoring === 'team' ? 'team' : 'fleet'
  const boats = row.entries || row.berths
  const divisions = racing !== 'fleet' || !row.schedule_only ? row.division_count : null
  // A boat's crew is the most it takes. Bigger ones often go with fewer.
  const most = racing === 'singlehanded' ? 0 : (row.crew_count ?? crewsOnBoats(row.boats, classes))
  return {
    shape: {
      racing,
      teams: boats || (row.teams ?? 1),
      divisions: divisions ?? row.divisions ?? row.division_count,
      crews: most === null ? (row.crews ?? 1) : Math.min(row.crews ?? most, most),
    },
    adjustable: {
      ...(boats ? {} : { teams: MAX_TEAMS }),
      ...(divisions === null ? { divisions: DIVISIONS.length } : {}),
      ...(most === null ? { crews: MAX_CREWS } : most > 1 ? { crews: most } : {}),
    },
  }
}

type SeatRow = ListRow & { event_id: number; published: 0 | 1; team: number; division: string; role: LineupRole | 'reserve'; seat: number }

const toPlace = (r: Pick<SeatRow, 'team' | 'division' | 'role' | 'seat'>) =>
  r.role === 'reserve' ? RESERVE : seatPlace({ team: r.team, division: r.division as Division, role: r.role, number: r.seat })

/** Who is where in these events' lineups, the drafts and what's published. Pass `conn` inside a transaction. */
async function seatsAt(eventIds: number[], people: HubPerson[], conn?: Conn) {
  const sql = `SELECT l.event_id, l.published, l.team, l.division, l.role, l.seat,
                      l.sailor_id, s.user_id, s.slug, s.grad_year, CONCAT(s.first_name, ' ', s.last_name) AS name
                 FROM hub_lineup_seats l JOIN sailors s ON s.id = l.sailor_id
                WHERE l.event_id IN (?) ORDER BY l.event_id, l.team, l.division, l.role, l.seat`
  const rows = await (conn ? connQuery<SeatRow>(conn, sql, [list(eventIds)]) : query<SeatRow>(sql, [list(eventIds)]))
  const find = personFinder(people)
  const at = (eventId: number, published: boolean): Placed<HubPerson>[] =>
    rows.filter((r) => r.event_id === eventId && !!r.published === published).map((r) => ({ person: find(r), place: toPlace(r) }))
  return { draft: (eventId: number) => at(eventId, false), published: (eventId: number) => at(eventId, true) }
}

export async function saveSeats(conn: Conn, eventId: number, published: boolean, placed: Placed<HubPerson>[]) {
  await connExec(conn, 'DELETE FROM hub_lineup_seats WHERE event_id = ? AND published = ?', [eventId, published])
  let reserves = 0
  const rows = placed.map(({ person, place }) => {
    const seat = parsePlace(place)
    const where = seat ? [seat.team, seat.division, seat.role, seat.number] : [0, '', RESERVE, ++reserves]
    return [eventId, published, ...where, person.sailorId]
  })
  if (rows.length) await connExec(conn, 'INSERT INTO hub_lineup_seats (event_id, published, team, division, role, seat, sailor_id) VALUES ?', [rows])
}

export interface EventLineup {
  eventId: number
  regattaId: number
  title: string
  startDate: string
  endDate: string
  season: string
  hidden: boolean
  /** The team is one of its hosts. */
  hosts: boolean
  /** Nothing about it has been published yet. */
  planning: boolean
  shape: LineupShape
  draft: Placed<HubPerson>[]
  published: Placed<HubPerson>[]
  isPublished: boolean
}

/** Whether a regatta is still on, and the team still in it. */
export const isOn = (l: Pick<EventLineup, 'hidden'>, standing: TeamStanding | undefined) => !l.hidden && !(standing && isOff(standing))

/**
 * Whether a regatta's lineup is the team's to fill: it has a berth, isn't on the schedule or among the entries at all but was
 * put on the calendar, or somebody has started a lineup. A host may not sail, and an alternate may never get a berth.
 */
export const isGoing = (l: Pick<EventLineup, 'draft' | 'isPublished' | 'hosts'>, standing: TeamStanding | undefined) =>
  !!standing?.boats || l.draft.length > 0 || l.isPublished || (!standing?.standing && !l.hosts)

/** The lineups of the team's regattas that touch these dates, with those nobody has started. */
export async function teamLineups(teamId: number, people: HubPerson[], { from, to }: { from: string; to: string }): Promise<EventLineup[]> {
  const [rows, classes] = await Promise.all([
    query<EventRow>(`${EVENTS} WHERE e.team_id = ? AND e.removed_at IS NULL AND r.end_date >= ? AND r.start_date <= ? ORDER BY r.start_date, r.end_date, r.name`, [teamId, from, to]),
    boatCrews(),
  ])
  const seats = await seatsAt(rows.map((r) => r.id), people)
  return rows.map((r) => {
    const [draft, published] = [seats.draft(r.id), seats.published(r.id)]
    return {
      eventId: r.id, regattaId: r.regatta_id, title: r.title, startDate: r.start_date, endDate: r.end_date, season: r.season,
      hidden: !!r.hidden, hosts: !!r.hosts, planning: !!r.planning, shape: withEveryone(shapeOf(r, classes).shape, draft), draft, published, isPublished: !!r.published_at,
    }
  })
}

/** A regatta's lineup as it was published, for the whole team. Null while there's none. */
export async function publishedLineup(teamId: number, eventId: number, people: HubPerson[]): Promise<HubLineup | null> {
  const [[row], seats, classes] = await Promise.all([
    query<EventRow>(`${EVENTS} WHERE e.id = ? AND e.team_id = ? AND l.published_at IS NOT NULL`, [eventId, teamId]),
    seatsAt([eventId], people),
    boatCrews(),
  ])
  const placed = seats.published(eventId)
  return row && placed.length ? { shape: withEveryone(shapeOf(row, classes).shape, placed), placed } : null
}

/** The people in the managers' draft. Pass `conn` inside a transaction. */
export const draftPeople = async (eventId: number, people: HubPerson[], conn?: Conn) => (await seatsAt([eventId], people, conn)).draft(eventId).map((p) => p.person)

/** The people in what was published, inside a transaction that has the event locked. */
export const publishedPeople = async (conn: Conn, eventId: number, people: HubPerson[]) => (await seatsAt([eventId], people, conn)).published(eventId).map((p) => p.person)

/** The draft with everything a manager chooses by. */
export async function lineupDraft(teamId: number, eventId: number, people: HubPerson[], clock: Clock): Promise<HubLineupDraft> {
  const [[row], seats, classes] = await Promise.all([
    query<EventRow>(`${EVENTS} WHERE e.id = ? AND e.team_id = ? AND e.removed_at IS NULL`, [eventId, teamId]),
    seatsAt([eventId], people),
    boatCrews(),
  ])
  if (!row) notFound('Regatta')
  const { shape, adjustable } = shapeOf(row, classes)
  const placed = seats.draft(eventId)
  const days = { startDate: row.start_date, endDate: row.end_date }
  const saturday = weekendsOf(days)[0]!
  const monday = addDays(saturday, -5)
  const sunday = addDays(saturday, 1)
  const [answers, around, earlier] = await Promise.all([
    answersFor(teamId, row.start_date, row.end_date),
    teamLineups(teamId, people, { from: monday, to: row.end_date > sunday ? row.end_date : sunday }),
    earlierLineups(teamId, row),
  ])
  const standings = await teamStandings(teamId, around.map((l) => l.regattaId))
  const others = around.filter((l) => l.eventId !== eventId && isOn(l, standings.get(l.regattaId)))
  const sameDays = others.filter((l) => datesOverlap(l, days))
  // The same regattas as in this weekend of the season planner (./hubSeason.ts).
  const going = (l: EventLineup) => weekendsOf(l)[0] === saturday && isGoing(l, standings.get(l.regattaId))
  const known = new Map([...people.filter((p) => p.sailorId), ...placed.map((p) => p.person)].map((p) => [p.key, p]))
  const notes = [...known.keys()].map((key) => {
    const elsewhere = sameDays.flatMap((l) =>
      l.draft.filter((p) => p.person.key === key).map((p) => ({ eventId: l.eventId, title: l.title, place: placeLabel(p.place, l.shape) })),
    )
    return [key, { answer: answers.get(known.get(key)!.sailorId!) ?? null, elsewhere }] as const
  })
  return {
    version: row.version,
    shape: withEveryone(shape, placed),
    adjustable,
    placed,
    published: row.published_at ? { ...localTime(row.published_at, clock.timeZone), by: row.published_by, placed: seats.published(eventId) } : null,
    notes: Object.fromEntries(notes),
    weekend: {
      saturday,
      going: around.some((l) => l.eventId === eventId && going(l)),
      others: others.filter(going).map((l) => ({ eventId: l.eventId, title: l.title, ...filledSeats(l.shape, l.draft) })),
    },
    earlier,
    over: row.end_date < today(clock),
    tells: notificationsOn() || !!pushKey(),
  }
}

// ---------------------------------------------------------------- changing the draft

const CHANGED = 'Someone else changed this lineup a moment ago. It now shows what they did: look at it, then try again.'

/** Run `change` on a regatta's draft, one manager at a time. */
export function withDraft<T>(
  teamId: number,
  eventId: number,
  people: HubPerson[],
  clock: Clock,
  change: (conn: Conn, now: { row: EventRow; shape: LineupShape; adjustable: HubLineupDraft['adjustable']; draft: Placed<HubPerson>[]; published: Placed<HubPerson>[] }) => Promise<T>,
): Promise<T> {
  return withTransaction(async (conn) => {
    await connQuery(conn, 'SELECT id FROM hub_events WHERE id = ? AND team_id = ? FOR UPDATE', [eventId, teamId])
    const [row] = await connQuery<EventRow>(conn, `${EVENTS} WHERE e.id = ? AND e.team_id = ? AND e.removed_at IS NULL`, [eventId, teamId])
    if (!row) notFound('Regatta')
    if (row.end_date < today(clock)) fail(409, 'This regatta is over, so its lineup stays as it was.')
    const [seats, classes] = [await seatsAt([eventId], people, conn), await connQuery<{ name: string; crews: number }>(conn, 'SELECT name, crew_count AS crews FROM boat_classes')]
    const draft = seats.draft(eventId)
    return change(conn, { row, ...shapeOf(row, classes), draft, published: seats.published(eventId) })
  })
}

export const checkVersion = (row: { version: number }, version: number) => {
  if (row.version !== version) fail(409, CHANGED)
}

/** Note that the draft changed, and say which version it is now. */
async function bump(conn: Conn, row: EventRow, sizes: Partial<Record<LineupSize, number>> = {}) {
  await connExec(conn, 'INSERT INTO hub_lineups SET ? ON DUPLICATE KEY UPDATE ?', [
    { event_id: row.id, version: row.version + 1, ...sizes },
    { version: row.version + 1, ...sizes },
  ])
  return row.version + 1
}

/** Put one person somewhere, or take them out, unless someone else has changed either place meanwhile. */
export function moveInLineup(teamId: number, eventId: number, move: HubLineupMoveInput, people: HubPerson[], clock: Clock) {
  return withDraft(teamId, eventId, people, clock, async (conn, { row, shape, draft }) => {
    const now = draft.find((p) => p.person.key === move.person)
    const inSeat = move.to && move.to !== RESERVE ? (draft.find((p) => p.place === move.to)?.person.key ?? null) : null
    if ((now?.place ?? null) !== move.from || inSeat !== move.instead) fail(409, CHANGED)
    const person = people.find((p) => p.key === move.person && p.sailorId) ?? (move.to ? undefined : now?.person)
    if (!person) fail(422, "They're not one of the team's sailors any more.")
    const next = movePlaced(draft, person, move.to)
    const room = new Set(seatsOf(withEveryone(shape, draft)).map(seatPlace))
    if (move.to && move.to !== RESERVE && !room.has(move.to)) fail(422, "There's no such seat at this regatta.")
    const version = await bump(conn, row)
    await saveSeats(conn, eventId, false, next)
    return { version, placed: next }
  })
}

/** Say how many teams, divisions or crews there are, where nothing else does. */
export function setLineupShape(teamId: number, eventId: number, { version, ...sizes }: HubLineupShapeInput, people: HubPerson[], clock: Clock) {
  return withDraft(teamId, eventId, people, clock, async (conn, { row, shape, adjustable, draft }) => {
    checkVersion(row, version)
    for (const [size, n] of Object.entries(sizes) as [LineupSize, number][]) {
      if (n > (adjustable[size] ?? -1)) fail(422, 'That comes from the regatta, so it can only be changed there.')
    }
    const room = new Set(seatsOf({ ...shape, ...sizes }).map(seatPlace))
    const lost = draft.filter((p) => p.place !== RESERVE && !room.has(p.place))
    if (lost.length) fail(409, `${lost[0]!.person.name} is in a seat that would go. Take them out of it first.`)
    await bump(conn, row, sizes)
  })
}

// ---------------------------------------------------------------- the same people as before

/** The team's regattas of the same kind before this one that have people to copy: from the RP once it's in, or from their lineup. */
function earlierLineups(teamId: number, row: EventRow) {
  return query<HubLineupDraft['earlier'][number]>(
    `SELECT r.id AS regattaId, r.name AS title, r.start_date AS startDate, r.end_date AS endDate
       FROM regattas r
      WHERE r.end_date < ? AND r.start_date > DATE_SUB(?, INTERVAL 2 YEAR) AND r.participant = ? AND r.singlehanded = ? AND (r.scoring = 'team') = ?
        AND r.hidden_at IS NULL
        AND (EXISTS(SELECT 1 FROM entries n JOIN rp_entries rp ON rp.entry_id = n.id WHERE n.regatta_id = r.id AND n.team_id = ?)
             OR EXISTS(SELECT 1 FROM hub_events e JOIN hub_lineup_seats l ON l.event_id = e.id AND NOT l.published
                        WHERE e.regatta_id = r.id AND e.team_id = ? AND e.removed_at IS NULL))
      ORDER BY r.start_date DESC, r.name LIMIT ?`,
    [row.start_date, row.start_date, row.participant, row.singlehanded, row.scoring === 'team', teamId, teamId, EARLIER],
  )
}

/** Who sailed for the team at a regatta: each of its entries, in order, is a team of the lineup. */
async function sailedAt(teamId: number, regattaId: number, shape: LineupShape, onTeam: Set<number>): Promise<{ seats: { place: string; sailorId: number }[]; leftOut: string[] } | null> {
  const rows = await query<{ entry_id: number; entry: string; division: Division; role: LineupRole; sailorId: number; name: string; races: number }>(
    `SELECT n.id AS entry_id, n.name AS entry, ra.division, rp.role, rp.sailor_id AS sailorId, CONCAT(s.first_name, ' ', s.last_name) AS name, COUNT(*) AS races
       FROM entries n JOIN rp_entries rp ON rp.entry_id = n.id JOIN races ra ON ra.id = rp.race_id JOIN sailors s ON s.id = rp.sailor_id
      WHERE n.regatta_id = ? AND n.team_id = ?
      GROUP BY n.id, n.name, ra.division, rp.role, rp.sailor_id
      ORDER BY n.name, n.id, races DESC, MIN(ra.number), rp.sailor_id`,
    [regattaId, teamId],
  )
  if (!rows.length) return null
  const entries = [...Map.groupBy(rows, (r) => r.entry_id).values()].slice(0, shape.teams)
  const picked = entries.map((lines) => sameLineup(lines, { divisions: DIVISIONS.slice(0, shape.divisions), crewCount: shape.crews, roster: onTeam }))
  return {
    seats: picked.flatMap(({ seats }, team) => {
      const numbers = new Map<string, number>()
      return seats.map(({ division, role, sailorId }) => {
        const number = (numbers.get(division + role) ?? 0) + 1
        numbers.set(division + role, number)
        return { place: seatPlace({ team: team + 1, division, role, number }), sailorId }
      })
    }),
    leftOut: picked.flatMap((p) => p.leftOut),
  }
}

/** Replace the draft with the people of an earlier regatta. Says who couldn't come along because they've left the team. */
export async function copyLineup(teamId: number, eventId: number, { version, regattaId }: HubLineupCopyInput, people: HubPerson[], clock: Clock) {
  const bySailor = new Map(people.flatMap((p) => (p.sailorId ? [[p.sailorId, p] as const] : [])))
  const { shape } = await lineupDraft(teamId, eventId, people, clock)
  const [sailed, [source]] = await Promise.all([
    sailedAt(teamId, regattaId, shape, new Set(bySailor.keys())),
    query<{ id: number }>('SELECT id FROM hub_events WHERE regatta_id = ? AND team_id = ? AND removed_at IS NULL', [regattaId, teamId]),
  ])
  const planned = sailed || !source ? [] : (await seatsAt([source.id], people)).draft(source.id)
  const room = new Set([RESERVE, ...seatsOf(shape).map(seatPlace)])
  const from = sailed?.seats.map((s) => ({ person: bySailor.get(s.sailorId)!, place: s.place })) ?? planned.filter((p) => bySailor.has(p.person.sailorId!) && room.has(p.place))
  const leftOut = [...new Set(sailed?.leftOut ?? planned.filter((p) => !bySailor.has(p.person.sailorId!)).map((p) => p.person.name))]
  if (!from.length) fail(409, "Nobody from that regatta's lineup can be used here.")
  // Someone who swapped boats at that regatta is only wanted once.
  const next = [...new Map(from.map((p) => [p.person.key, p])).values()]
  await withDraft(teamId, eventId, people, clock, async (conn, { row }) => {
    checkVersion(row, version)
    await bump(conn, row)
    await saveSeats(conn, eventId, false, next)
  })
  return { leftOut }
}

// ---------------------------------------------------------------- for the RP

/** Who the team's lineup has at an entry's regatta, for its RP: what was published, or else the draft. Only for the team's managers. */
export async function lineupForRp(userId: string, regattaId: number, entryId: number) {
  const [row] = await query<{ event_id: number; published: 0 | 1; nth: number }>(
    `SELECT e.id AS event_id, l.published_at IS NOT NULL AS published,
            (SELECT COUNT(*) FROM entries o WHERE o.regatta_id = n.regatta_id AND o.team_id = n.team_id AND (o.name < n.name OR (o.name = n.name AND o.id <= n.id))) AS nth
       FROM entries n
       JOIN hub_events e ON e.regatta_id = n.regatta_id AND e.team_id = n.team_id AND e.removed_at IS NULL
       JOIN team_hubs h ON h.team_id = n.team_id AND h.enabled
       JOIN hub_lineups l ON l.event_id = e.id
      WHERE n.id = ? AND n.regatta_id = ? AND ${isManager('n.team_id', '?')}`,
    [entryId, regattaId, userId],
  )
  if (!row) return null
  const lines = await query<{ division: Division; role: LineupRole; sailorId: number; name: string }>(
    `SELECT l.division, l.role, l.sailor_id AS sailorId, CONCAT(s.first_name, ' ', s.last_name) AS name
       FROM hub_lineup_seats l JOIN sailors s ON s.id = l.sailor_id
      WHERE l.event_id = ? AND l.published = ? AND l.team = ?
      ORDER BY l.division, l.role, l.seat`,
    [row.event_id, row.published, row.nth],
  )
  return lines.length ? { published: !!row.published, lines } : null
}

// ---------------------------------------------------------------- someone's own places

export interface PublishedPlace {
  eventId: number
  regattaId: number
  title: string
  startDate: string
  endDate: string
  team: TeamRef
  /** "A skipper", "Reserve" */
  place: string
}

/** Where an account's sailor is in the published lineups of these events, soonest first. Only in hubs they can open. */
export async function publishedPlaces(userId: string, eventIds: number[]): Promise<PublishedPlace[]> {
  if (!eventIds.length) return []
  const [rows, classes] = await Promise.all([
    query<EventRow & Pick<SeatRow, 'team' | 'division' | 'role' | 'seat'> & { slug: string; school_name: string }>(
      `SELECT x.*, l.team, l.division, l.role, l.seat, t.slug, t.school_name
         FROM hub_lineup_seats l
         JOIN sailors s ON s.id = l.sailor_id AND s.user_id = ?
         JOIN (${EVENTS} WHERE e.id IN (?) AND e.removed_at IS NULL AND l.published_at IS NOT NULL) x ON x.id = l.event_id
         JOIN hub_events e ON e.id = l.event_id
         JOIN team_hubs h ON h.team_id = e.team_id AND h.enabled
         JOIN teams t ON t.id = e.team_id
        WHERE l.published AND ${isMember('e.team_id', 's.user_id')}
        ORDER BY x.start_date, x.end_date, x.title`,
      [userId, eventIds],
    ),
    boatCrews(),
  ])
  return rows.map((r) => {
    const place = toPlace(r)
    return {
      eventId: r.id, regattaId: r.regatta_id, title: r.title, startDate: r.start_date, endDate: r.end_date,
      team: { slug: r.slug, schoolName: r.school_name },
      place: placeLabel(place, withEveryone(shapeOf(r, classes).shape, [{ person: null, place }])),
    }
  })
}
