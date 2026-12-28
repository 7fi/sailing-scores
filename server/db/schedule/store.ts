/**
 * Loading what the plan needs, and carrying it out inside the caller's transaction. As in the sync, the database can be far
 * away: reads go together, and writes wait for the next round trip (see `batch` in statements.ts).
 */
import type { ScheduleSource } from '../../../shared/types/schedule'
import { seasonName } from '../../../shared/utils/format'
import { nextSlug, slugify } from '../../../shared/utils/slug'
import { addDays } from '../../../shared/utils/weekend'
import { list, type Batch, type Statement } from '../statements'
import { teamOf } from './codes'
import type { ListedEvent, ListedTeam } from './event'
import { hostTeams, namesOf, type Team } from './hosts'
import { joinRegattas } from './join'
import { inWomensName, racingOfRegatta } from './match'
import { inOrder, mergeEvents, type MergedSchedule } from './merge'
import { PAST_DAYS, hostsOf, type Placed, type Plan, type State, type StoredRegatta } from './plan'
import type { Tab } from './sources'
import { atWeekend } from './text'

type Id = { id: number }

const parsed = <T>(json: T | string): T => (typeof json === 'string' ? (JSON.parse(json) as T) : json)

// ---------------------------------------------------------------- loading

const TEAMS = `SELECT t.id, t.slug, t.source_key AS sourceKey, t.school_name AS schoolName, t.nickname, c.abbreviation AS conference
  FROM teams t LEFT JOIN conferences c ON c.id = t.conference_id`

export type StoredTeam = Team & { sourceKey: string | null }

/** Not techscore's, nor made or scored by anyone here. */
const NOBODYS = 'r.source_key IS NULL AND r.created_by IS NULL AND NOT EXISTS(SELECT 1 FROM entries e WHERE e.regatta_id = r.id)'
/** Here because of the schedule. Someone may have changed its details, which are then theirs to keep. */
export const SCHEDULE_ONLY = `${NOBODYS} AND EXISTS(SELECT 1 FROM regatta_schedules o WHERE o.regatta_id = r.id)`

interface RegattaRow {
  id: number
  name: string
  start_date: string
  end_date: string
  scoring: string
  singlehanded: 0 | 1
  participant: string
  schedule_only: 0 | 1
  hosts: string | null
}

/** Regattas that end on a day or later. */
const regattasFrom = (since: string): Statement => [
  `SELECT r.id, r.name, r.start_date, r.end_date, r.scoring, r.singlehanded, r.participant, ${SCHEDULE_ONLY} AS schedule_only,
          (SELECT GROUP_CONCAT(h.team_id) FROM regatta_hosts h WHERE h.regatta_id = r.id) AS hosts
     FROM regattas r WHERE r.start_date >= ? AND r.end_date >= ?`,
  [addDays(since, -31), since],
]

function toStored(rows: RegattaRow[], teams: Team[]): StoredRegatta[] {
  const byId = new Map(teams.map((t) => [t.id, t]))
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    start: r.start_date,
    end: r.end_date,
    unsure: !!r.schedule_only && !atWeekend({ start: r.start_date, end: r.end_date }),
    racing: racingOfRegatta(r.name, r.scoring === 'team', !!r.singlehanded),
    women: r.participant === 'women' ? true : inWomensName(r.name),
    scheduleOnly: !!r.schedule_only,
    hosts: (r.hosts?.split(',') ?? []).flatMap((id) => {
      const t = byId.get(Number(id))
      return t ? [{ slug: t.slug, names: namesOf(t) }] : []
    }),
  }))
}

export async function loadTeams({ run }: Batch): Promise<StoredTeam[]> {
  const [teams] = (await run([[TEAMS]])) as [StoredTeam[]]
  return teams
}

export async function loadRegattas({ run }: Batch, since: string): Promise<{ regattas: StoredRegatta[]; teams: StoredTeam[] }> {
  const [teams, regattas] = (await run([[TEAMS], regattasFrom(since)])) as [StoredTeam[], RegattaRow[]]
  return { teams, regattas: toStored(regattas, teams) }
}

export async function loadState({ run }: Batch, today: string): Promise<State> {
  const since = addDays(today, -PAST_DAYS - 7)
  const [teams, regattas, events, apart] = (await run([
    [TEAMS],
    regattasFrom(since),
    ['SELECT id, source, gid, event_key, regatta_id, gone_at, data FROM schedule_events WHERE end_date >= ?', [since]],
    ['SELECT event_id, regatta_id FROM schedule_event_not'],
  ])) as [StoredTeam[], RegattaRow[], EventRow[], { event_id: number; regatta_id: number }[]]
  return {
    teams,
    regattas: toStored(regattas, teams),
    events: events.map((e) => ({ id: e.id, source: e.source, gid: e.gid, key: e.event_key, regattaId: e.regatta_id, gone: !!e.gone_at, event: parsed(e.data) })),
    apart: new Set(apart.map((a) => `${a.event_id}:${a.regatta_id}`)),
  }
}

// ---------------------------------------------------------------- venues

/** How far back a team's usual venue is worked out from, and how clear it has to be. */
const VENUE_YEARS = 3
const VENUE_TIMES = 3
const VENUE_SHARE = 0.75

type Venues = Map<number, number>
type VenueRow = { team_id: number; venue_id: number; n: number; total: number }

/** Where each team has hosted by itself, and how often. */
const venuesSince = (today: string): Statement => [
  `SELECT h.team_id, r.venue_id, COUNT(*) AS n, SUM(COUNT(*)) OVER (PARTITION BY h.team_id) AS total
     FROM regattas r JOIN regatta_hosts h ON h.regatta_id = r.id
     LEFT JOIN regatta_schedules s ON s.regatta_id = r.id AND s.owned
    WHERE r.start_date BETWEEN ? AND ? AND r.venue_id IS NOT NULL AND s.regatta_id IS NULL
      AND (SELECT COUNT(*) FROM regatta_hosts o WHERE o.regatta_id = r.id) = 1
    GROUP BY h.team_id, r.venue_id`,
  [addDays(today, -365 * VENUE_YEARS), today],
]

/** The venue each team nearly always hosts at, for the teams that have one. */
const usualVenues = (rows: VenueRow[]): Venues =>
  new Map(rows.filter((v) => v.n >= VENUE_TIMES && v.n / v.total >= VENUE_SHARE).map((v) => [v.team_id, v.venue_id]))

/** A regatta's venue: the hosts' usual one, unless the sheet says it's somewhere else. "BU@H" is at Harvard's. */
function venueFor(place: string | null, hosts: Team[], usual: Venues, teams: Team[]): number | null {
  const venues = new Set((place ? hostTeams(place, null, teams) : hosts).map((t) => usual.get(t.id)))
  return venues.size === 1 ? ([...venues][0] ?? null) : null
}

// ---------------------------------------------------------------- what the sheets make of a regatta

/** The regatta's own columns, as far as an event says. */
const columnsOf = (e: ListedEvent, { start, end }: { start: string; end: string }, women: boolean | null, venueId: number | null) => ({
  name: e.name.slice(0, 160),
  start_date: start,
  end_date: end,
  venue_id: venueId,
  scoring: e.racing === 'team' ? 'team' : e.combined ? 'combined' : 'standard',
  division_count: e.divisions ?? 2,
  singlehanded: e.racing === 'singlehanded',
  participant: women ? 'women' : 'coed',
  type: e.type,
})

/** The seasons' ids by slug, adding ones that are new: fall is August to December and spring January to July. */
async function seasonIds(db: Batch, slugs: string[]): Promise<Map<string, number>> {
  const read: Statement = ['SELECT id, slug FROM seasons WHERE slug IN (?)', [list(slugs)]]
  let [seasons] = (await db.run([read])) as [(Id & { slug: string })[]]
  const missing = slugs.filter((slug) => !seasons.some((s) => s.slug === slug))
  if (missing.length) {
    db.later([
      'INSERT INTO seasons (slug, name, start_date, end_date) VALUES ?',
      [missing.map((slug) => {
        const year = 2000 + Number(slug.slice(1))
        return [slug, seasonName(slug), ...(slug[0] === 'f' ? [`${year}-08-01`, `${year}-12-31`] : [`${year}-01-01`, `${year}-07-31`])]
      })],
    ])
    ;[seasons] = (await db.run([read])) as [(Id & { slug: string })[]]
  }
  return new Map(seasons.map((s) => [s.slug, s.id]))
}

/** Add a regatta for each event, and give their ids. The rest of their details are set with their schedules. */
export async function addRegattas(db: Batch, events: ListedEvent[]): Promise<number[]> {
  if (!events.length) return []
  const seasons = await seasonIds(db, [...new Set(events.map((e) => e.season))])
  const ids = [...seasons.values()]
  const [now, old] = (await db.run([
    ['SELECT season_id, slug FROM regattas WHERE season_id IN (?)', [ids]],
    ['SELECT season_id, slug FROM regatta_addresses WHERE season_id IN (?)', [ids]],
  ])) as { season_id: number; slug: string }[][]
  const taken = new Map(ids.map((id) => [id, [...now!, ...old!].filter((r) => r.season_id === id).map((r) => r.slug)]))
  const added = events.map((event) => {
    const season = seasons.get(event.season)!
    const slug = nextSlug((slugify(event.name) || 'regatta').slice(0, 88).replace(/-+$/, ''), taken.get(season)!)
    taken.get(season)!.push(slug)
    return { season, slug, ...columnsOf(event, event, event.women, null) }
  })
  db.later([
    `INSERT INTO regattas (season_id, slug, name, start_date, end_date, venue_id, scoring, division_count, singlehanded, participant, type, status) VALUES ?`,
    [added.map((r) => [...Object.values(r), 'scheduled'])],
  ])
  const [rows] = (await db.run([['SELECT id, season_id, slug FROM regattas WHERE (season_id, slug) IN (?)', [added.map((r) => [r.season, r.slug])]]])) as [
    { id: number; season_id: number; slug: string }[],
  ]
  return added.map((r) => rows.find((x) => x.season_id === r.season && x.slug === r.slug)!.id)
}

// ---------------------------------------------------------------- carrying out a plan

/** Leaves its last writes waiting in `db`. */
export async function applyPlan(db: Batch, plan: Plan, state: State, today: string, read: Tab[]): Promise<void> {
  const fresh = await addRegattas(db, plan.fresh.map((at) => plan.placed[at]!.event))
  const idOf = (p: Placed) => (!p.regatta ? null : 'id' in p.regatta ? p.regatta.id : fresh[p.regatta.fresh]!)
  const regattas = new Set<number>()

  // What each sheet says. A renamed event can take the key another has given up, so those are put out of the way first.
  const moved = plan.placed.filter((p) => p.stored && p.stored.key !== p.event.key)
  if (moved.length) db.later(["UPDATE schedule_events SET event_key = CONCAT('~', id) WHERE id IN (?)", [moved.map((p) => p.stored!.id)]])
  const added: unknown[][] = []
  for (const p of plan.placed) {
    const { event, stored, note } = p
    const regattaId = idOf(p)
    if (regattaId) regattas.add(regattaId)
    if (stored?.regattaId && stored.regattaId !== regattaId) regattas.add(stored.regattaId)
    const data = JSON.stringify(event)
    const row = { event_key: event.key, gid: p.tab.gid, name: event.name.slice(0, 160), start_date: event.start, end_date: event.end, regatta_id: regattaId, note, data }
    if (!stored) added.push([event.source, ...Object.values(row)])
    else if (stored.gone || stored.gid !== p.tab.gid || stored.key !== event.key || stored.regattaId !== regattaId || JSON.stringify(sorted(stored.event)) !== JSON.stringify(sorted(event))) {
      db.later(['UPDATE schedule_events SET ?, gone_at = NULL WHERE id = ?', [row, stored.id]])
    }
  }
  const seen = plan.placed.flatMap((p) => p.stored?.id ?? [])
  if (seen.length) db.later(['UPDATE schedule_events SET last_seen_at = UTC_TIMESTAMP() WHERE id IN (?)', [seen]])
  if (added.length) {
    db.later([
      `INSERT INTO schedule_events (source, event_key, gid, name, start_date, end_date, regatta_id, note, data, first_seen_at, last_seen_at)
       VALUES ${added.map(() => '(?, UTC_TIMESTAMP(), UTC_TIMESTAMP())').join(', ')}`,
      added,
    ])
  }
  if (plan.gone.length) {
    db.later(['UPDATE schedule_events SET gone_at = UTC_TIMESTAMP() WHERE id IN (?)', [plan.gone.map((e) => e.id)]])
    for (const e of plan.gone) if (e.regattaId) regattas.add(e.regattaId)
  }

  for (const { keep, gone } of plan.joins) {
    await joinRegattas(db, keep, gone)
    regattas.delete(gone)
    regattas.add(keep)
  }
  await refreshSchedules(db, [...regattas], state.teams, today)
  if (read.length) {
    db.later([
      'UPDATE regatta_schedules SET read_at = UTC_TIMESTAMP() WHERE gone_at IS NULL AND (source, gid) IN (?)',
      [read.map((t) => [t.source, t.gid])],
    ])
  }
  // One only the schedule had, over for a week without a result, wasn't sailed, or techscore has it as one that wasn't recognised.
  db.later([
    `UPDATE regattas r JOIN regatta_schedules s ON s.regatta_id = r.id
        SET r.hidden_at = UTC_TIMESTAMP()
      WHERE s.owned AND r.hidden_at IS NULL AND r.end_date < ?`,
    [addDays(today, -PAST_DAYS)],
  ])
}

/** MySQL keeps a JSON object's keys in an order of its own. */
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted)
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)]))
}

// ---------------------------------------------------------------- schedules

interface EventRow {
  id: number
  source: ScheduleSource
  event_key: string
  regatta_id: number | null
  gone_at: Date | null
  gid: string
  data: ListedEvent | string
}

type TeamRow = [regatta: number, team: number | null, code: string, conference: string | null, boat: number, status: string, droppedOn: string | null, position: number]

/**
 * Put regattas' schedules together again from their events, and with them the regattas' own details where those are the
 * schedule's to set. Leaves its writes waiting in `db`.
 */
export async function refreshSchedules(db: Batch, regattaIds: number[], teams: Team[], today: string) {
  if (!regattaIds.length) return
  const [regattas, events, hosts, before, venues] = (await db.run([
    [
      // Locked, so a change someone is making to one here is seen (see lockOpenRegatta).
      `SELECT r.id, s.owned, ${NOBODYS} AS free
         FROM regattas r LEFT JOIN regatta_schedules s ON s.regatta_id = r.id WHERE r.id IN (?) FOR UPDATE`,
      [regattaIds],
    ],
    ['SELECT id, source, gid, event_key, regatta_id, gone_at, data FROM schedule_events WHERE regatta_id IN (?) ORDER BY id', [regattaIds]],
    ['SELECT regatta_id, team_id FROM regatta_hosts WHERE regatta_id IN (?)', [regattaIds]],
    [
      `SELECT regatta_id, team_id, code, conference, boat, status, dropped_on, position FROM regatta_schedule_teams
        WHERE regatta_id IN (?) ORDER BY regatta_id, position`,
      [regattaIds],
    ],
    venuesSince(today),
  ])) as [
    { id: number; owned: 0 | 1 | null; free: 0 | 1 }[],
    EventRow[],
    { regatta_id: number; team_id: number }[],
    { regatta_id: number; team_id: number | null; code: string; conference: string | null; boat: number; status: string; dropped_on: string | null; position: number }[],
    VenueRow[],
  ]
  const usual = usualVenues(venues)
  const byId = new Map(teams.map((t) => [t.id, t]))
  const newTeams: TeamRow[] = []
  const without: number[] = []
  const changedTeams: number[] = []
  const newHosts: [number, number][] = []
  const changedHosts: number[] = []

  for (const { id, owned: said, free } of regattas) {
    const all = events.filter((e) => e.regatta_id === id)
    if (!all.length) {
      without.push(id)
      continue
    }
    const live = all.filter((e) => !e.gone_at)
    const gone = !live.length
    // Without a schedule of its own yet, it's the schedule's only if nobody else put it here.
    const owned = !!(said ?? free)
    const hostIds = hosts.filter((h) => h.regatta_id === id).map((h) => h.team_id)
    const listed = (gone ? all : live).map((row) => ({ ...row, event: parsed(row.data) }))
    const hostsNow = owned ? (inOrder(listed, []).map((e) => hostsOf(e.event, teams)).find((h) => h.length) ?? []) : hostIds.flatMap((h) => byId.get(h) ?? [])
    // Once every sheet has dropped it, what they last said stays.
    const from = inOrder(listed, hostsNow.map((t) => t.conference))
    const main = from[0]!
    const merged = mergeEvents(from.map((e) => e.event))
    if (owned) {
      const women = from.find((e) => e.event.women != null)?.event.women ?? null
      db.later([
        'UPDATE regattas SET ?, hidden_at = IF(?, COALESCE(hidden_at, UTC_TIMESTAMP()), NULL) WHERE id = ?',
        [columnsOf(main.event, merged, women, venueFor(merged.place, hostsNow, usual, teams)), merged.cancelled || gone, id],
      ])
      const now = hostsNow.map((t) => t.id)
      if (now.length !== hostIds.length || now.some((t) => !hostIds.includes(t))) {
        changedHosts.push(id)
        newHosts.push(...now.map((t): [number, number] => [id, t]))
      }
    }
    db.later(scheduleStatement(id, merged, main.gid, owned, gone))

    const had = before.filter((b) => b.regatta_id === id).map((b): TeamRow => [id, b.team_id, b.code, b.conference, b.boat, b.status, b.dropped_on, b.position])
    const now = teamRows(id, merged.teams, had, teams)
    if (JSON.stringify(now) !== JSON.stringify(had)) {
      changedTeams.push(id)
      newTeams.push(...now)
    }
  }

  if (without.length) db.later(['DELETE FROM regatta_schedules WHERE regatta_id IN (?)', [without]])
  if (changedHosts.length) db.later(['DELETE FROM regatta_hosts WHERE regatta_id IN (?)', [changedHosts]])
  if (newHosts.length) db.later(['INSERT INTO regatta_hosts (regatta_id, team_id) VALUES ?', [newHosts]])
  if (changedTeams.length) db.later(['DELETE FROM regatta_schedule_teams WHERE regatta_id IN (?)', [changedTeams]])
  if (newTeams.length) {
    db.later(['INSERT INTO regatta_schedule_teams (regatta_id, team_id, code, conference, boat, status, dropped_on, position) VALUES ?', [newTeams]])
  }
}

function scheduleStatement(regattaId: number, m: MergedSchedule, gid: string, owned: boolean, gone: boolean): Statement {
  const fields = {
    source: m.source, gid, owned, report_time: m.report, report_time_later: m.reportLater, start_time: m.startTime, drop_deadline: m.deadline,
    drop_deadline_text: m.deadlineText?.slice(0, 120) ?? null, format: m.format?.slice(0, 255) ?? null, boats: m.boats?.slice(0, 255) ?? null,
    place: m.place?.slice(0, 255) ?? null, notes: m.notes, berths: m.berths.length ? JSON.stringify(m.berths) : null, cancelled: m.cancelled,
  }
  return [
    `INSERT INTO regatta_schedules SET ?, regatta_id = ?, read_at = UTC_TIMESTAMP(), gone_at = IF(?, UTC_TIMESTAMP(), NULL)
     ON DUPLICATE KEY UPDATE ?, read_at = IF(?, read_at, UTC_TIMESTAMP()), gone_at = IF(?, COALESCE(gone_at, UTC_TIMESTAMP()), NULL)`,
    [fields, regattaId, gone, fields, gone, gone],
  ]
}

function teamRows(regattaId: number, listed: ListedTeam[], had: TeamRow[], teams: Team[]): TeamRow[] {
  const idOf = new Map(teams.map((t) => [t.slug, t.id]))
  const now = oneOfEach(listed).map((t, i): TeamRow => {
    const team = teamOf(t.code, t.conference)
    return [regattaId, (team && idOf.get(team.slug)) ?? null, t.code.slice(0, 16), t.conference, t.boat, t.status, t.droppedOn, i + 1]
  })
  // A team that has gone from the list without being among the drops: its hub has the regatta, and should say what happened.
  const still = new Set(now.map((r) => r[1]))
  const codes = new Set(now.map((r) => `${r[2]} ${r[4]}`))
  const removed = had.filter((r) => r[1] && !still.has(r[1]) && !codes.has(`${r[2]} ${r[4]}`))
  return [...now, ...removed.map((r, i): TeamRow => [r[0], r[1], r[2], r[3], r[4], 'removed', null, now.length + i + 1])]
}

/**
 * Each school's boat once. One that's in, and also waiting, is waiting with its next boat. One that's in and also among the
 * drops is in: of ten such in 2026, six sailed.
 */
export function oneOfEach(teams: ListedTeam[]): ListedTeam[] {
  const boats = new Map<string, ListedTeam>()
  for (const status of ['scheduled', 'alternate', 'dropped'] as const) {
    for (const t of teams.filter((x) => x.status === status)) {
      let { boat } = t
      if (status !== 'dropped') while (boats.has(`${t.code} ${boat}`)) boat++
      const key = `${t.code} ${boat}`
      if (!boats.has(key)) boats.set(key, { ...t, boat })
    }
  }
  return [...boats.values()]
}
