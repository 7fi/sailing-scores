/**
 * The team hub: whether a team has it on, and who is on the team.
 *
 * A team's people are its managers plus its sailors: everyone on the latest season's roster (or one
 * already set up for a coming season), and everyone on the roster before that who hasn't graduated,
 * so nobody drops out while a new season's roster is being filled in. A manager can shut a sailor
 * out (hub_removed_sailors). A sailor gets in once their record is linked to an account.
 *
 * Site admins get no access by being admins: what a team writes here is the team's.
 */
import type { HubPerson } from '../../../shared/types/hub'
import type { ManagerRole, TeamRef } from '../../../shared/types/api'
import { connQuery, query, queryOne, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'

// ---------------------------------------------------------------- access rules, as SQL
// The arguments are column names from our own queries, never user input.

export const LATEST_SEASON = '(SELECT MAX(start_date) FROM seasons WHERE start_date <= CURRENT_DATE())'
const SEASON_BEFORE = `(SELECT MAX(start_date) FROM seasons WHERE start_date < ${LATEST_SEASON})`
/** The class graduating at the end of this academic year. */
const SENIORS = '(YEAR(CURRENT_DATE()) + (MONTH(CURRENT_DATE()) >= 8))'

/** The sailor (a `sailors` alias) is one of their team's people. */
const sailorOnTeam = (s: string) => `(
  EXISTS(SELECT 1 FROM roster_entries re JOIN seasons se ON se.id = re.season_id
          WHERE re.sailor_id = ${s}.id AND re.team_id = ${s}.team_id
            AND (se.start_date >= ${LATEST_SEASON}
                 OR (se.start_date >= ${SEASON_BEFORE} AND (${s}.grad_year IS NULL OR ${s}.grad_year >= ${SENIORS}))))
  AND NOT EXISTS(SELECT 1 FROM hub_removed_sailors x WHERE x.team_id = ${s}.team_id AND x.sailor_id = ${s}.id))`

export const isManager = (team: string, user: string) =>
  `EXISTS(SELECT 1 FROM team_managers tm WHERE tm.team_id = ${team} AND tm.user_id = ${user})`

/** Coaches count as going to every practice until they say otherwise. */
export const isCoach = (team: string, user: string) =>
  `EXISTS(SELECT 1 FROM team_managers tc WHERE tc.team_id = ${team} AND tc.user_id = ${user} AND tc.role = 'coach')`

export const isMember = (team: string, user: string) =>
  `(${isManager(team, user)}
    OR EXISTS(SELECT 1 FROM sailors ms WHERE ms.user_id = ${user} AND ms.team_id = ${team} AND ${sailorOnTeam('ms')}))`

// ---------------------------------------------------------------- the switch

export async function hubEnabled(teamId: number): Promise<boolean> {
  return !!(await queryOne('SELECT 1 FROM team_hubs WHERE team_id = ? AND enabled', [teamId]))
}

/** Turn a team's hub on or off. The first time on, it starts with one channel for everyone. */
export async function setHubEnabled(teamId: number, userId: string, enabled: boolean) {
  await query(
    `INSERT INTO team_hubs (team_id, enabled, changed_by) VALUES (?, ?, ?) AS new
     ON DUPLICATE KEY UPDATE enabled = new.enabled, changed_by = new.changed_by`,
    [teamId, enabled, userId],
  )
  if (enabled) {
    await query(
      `INSERT INTO hub_channels (team_id, name, everyone, created_by)
       SELECT ?, 'general', TRUE, ? FROM DUAL
        WHERE NOT EXISTS(SELECT 1 FROM hub_channels c WHERE c.team_id = ? AND c.event_id IS NULL)`,
      [teamId, userId, teamId],
    )
  }
}

/** The teams whose hub this user can open. */
export function hubsOf(userId: string) {
  return query<TeamRef>(
    `SELECT t.slug, t.school_name AS schoolName
       FROM team_hubs h JOIN teams t ON t.id = h.team_id JOIN \`user\` u ON u.id = ?
      WHERE h.enabled AND ${isMember('h.team_id', 'u.id')}
      ORDER BY t.school_name`,
    [userId],
  )
}

/** The teams someone manages or sails for now, whether they use the hub or not. */
export async function teamsOf(userId: string) {
  const rows = await query<{ id: number; slug: string; school_name: string; conference: string | null; hub: 0 | 1; manager: 0 | 1 }>(
    `SELECT t.id, t.slug, t.school_name, c.abbreviation AS conference, COALESCE(h.enabled, 0) AS hub, ${isManager('t.id', 'u.id')} AS manager
       FROM \`user\` u
       JOIN teams t ON t.id IN (SELECT m.team_id FROM team_managers m WHERE m.user_id = u.id UNION SELECT s.team_id FROM sailors s WHERE s.user_id = u.id)
       LEFT JOIN conferences c ON c.id = t.conference_id
       LEFT JOIN team_hubs h ON h.team_id = t.id
      WHERE u.id = ? AND ${isMember('t.id', 'u.id')}
      ORDER BY t.school_name`,
    [userId],
  )
  return rows.map((r) => ({ id: r.id, slug: r.slug, schoolName: r.school_name, conference: r.conference, hub: !!r.hub, manager: !!r.manager }))
}

/** What this user is in a team's hub, or null if it's off or they aren't on the team. */
export async function hubMembership(teamId: number, userId: string): Promise<{ manager: boolean } | null> {
  const row = await queryOne<{ manager: 0 | 1 }>(
    `SELECT ${isManager('h.team_id', 'u.id')} AS manager
       FROM team_hubs h JOIN \`user\` u ON u.id = ?
      WHERE h.team_id = ? AND h.enabled AND ${isMember('h.team_id', 'u.id')}`,
    [userId, teamId],
  )
  return row ? { manager: !!row.manager } : null
}

// ---------------------------------------------------------------- people

export async function hubPeople(teamId: number): Promise<HubPerson[]> {
  const [sailors, managers] = await Promise.all([
    query<{ id: number; user_id: string | null; slug: string; name: string; grad_year: number | null }>(
      `SELECT s.id, s.user_id, s.slug, CONCAT(s.first_name, ' ', s.last_name) AS name, s.grad_year
         FROM sailors s WHERE s.team_id = ? AND ${sailorOnTeam('s')}`,
      [teamId],
    ),
    query<{ user_id: string; role: ManagerRole; name: string; slug: string | null }>(
      `SELECT m.user_id, m.role, u.name, s.slug
         FROM team_managers m JOIN \`user\` u ON u.id = m.user_id
         LEFT JOIN sailors s ON s.user_id = u.id
        WHERE m.team_id = ?`,
      [teamId],
    ),
  ])
  const roles = new Map(managers.map((m) => [m.user_id, m.role]))
  const accounts = new Set(sailors.map((s) => s.user_id))
  const people: HubPerson[] = [
    ...sailors.map((s) => ({
      key: `s${s.id}`,
      sailorId: s.id,
      userId: s.user_id,
      name: s.name,
      slug: s.slug,
      gradYear: s.grad_year,
      role: (s.user_id && roles.get(s.user_id)) || null,
    })),
    ...managers
      .filter((m) => !accounts.has(m.user_id))
      .map((m) => ({ key: `u${m.user_id}`, sailorId: null, userId: m.user_id, name: m.name, slug: m.slug, gradYear: null, role: m.role })),
  ]
  return people.sort((a, b) => a.name.localeCompare(b.name))
}

/** Shut a sailor out of the hub, or let them back in. */
export async function setSailorRemoved(teamId: number, sailorId: number, removed: boolean) {
  if (!removed) {
    await query('DELETE FROM hub_removed_sailors WHERE team_id = ? AND sailor_id = ?', [teamId, sailorId])
    return
  }
  const sailor = await queryOne<{ manager: 0 | 1 }>(
    `SELECT s.user_id IS NOT NULL AND ${isManager('s.team_id', 's.user_id')} AS manager FROM sailors s WHERE s.id = ? AND s.team_id = ?`,
    [sailorId, teamId],
  )
  if (!sailor) fail(422, "That sailor isn't on this team.")
  if (sailor.manager) fail(409, 'They manage the team. Remove them as a manager first.')
  await query('INSERT IGNORE INTO hub_removed_sailors (team_id, sailor_id) VALUES (?, ?)', [teamId, sailorId])
}

export function removedSailors(teamId: number) {
  return query<{ sailorId: number; name: string; slug: string }>(
    `SELECT s.id AS sailorId, CONCAT(s.first_name, ' ', s.last_name) AS name, s.slug
       FROM hub_removed_sailors x JOIN sailors s ON s.id = x.sailor_id
      WHERE x.team_id = ? ORDER BY s.last_name, s.first_name`,
    [teamId],
  )
}

// ---------------------------------------------------------------- lists of people (a channel's members, an event's roster)

/** The two tables that hold a list of people, and what each list belongs to. */
const LISTS = {
  hub_channel_members: 'channel_id',
  hub_event_roster: 'event_id',
} as const
type ListTable = keyof typeof LISTS

/** The user is on the list belonging to `owner`, by account or by the sailor record they've claimed. */
export const isListed = (table: ListTable, owner: string, user: string) =>
  `EXISTS(SELECT 1 FROM ${table} l LEFT JOIN sailors ls ON ls.id = l.sailor_id
           WHERE l.${LISTS[table]} = ${owner} AND (l.user_id = ${user} OR ls.user_id = ${user}))`

/** The user is on the event's roster. For an event for everyone, check isMember too unless it's known. */
export const isOnRoster = (event: string, user: string) => `(NOT ${event}.planning AND (${event}.everyone OR ${isListed('hub_event_roster', `${event}.id`, user)}))`

/** The user sails for the team, is on the event's roster and isn't a coach: who a regatta's sailors-only chat is for. */
export const isSailorGoing = (event: string, user: string) =>
  `(${isOnRoster(event, user)} AND NOT ${isCoach(`${event}.team_id`, user)}
    AND EXISTS(SELECT 1 FROM sailors gs WHERE gs.user_id = ${user} AND gs.team_id = ${event}.team_id))`

export interface ListRow {
  sailor_id: number | null
  /** The account on the row, or the one linked to its sailor. */
  user_id: string | null
  name: string
  slug: string | null
  grad_year: number | null
}

/**
 * Match list rows to the team's people. Someone can be listed under one key and be on the team under
 * the other: a manager added by account who later claims a sailor, or a sailor who has left the
 * rosters but still coaches. People no longer on the team stay listed, so past rosters read right.
 */
export function personFinder(people: HubPerson[]): (row: ListRow) => HubPerson {
  const bySailor = new Map(people.filter((p) => p.sailorId).map((p) => [p.sailorId, p]))
  const byUser = new Map(people.filter((p) => p.userId).map((p) => [p.userId, p]))
  return (r) =>
    (r.sailor_id && bySailor.get(r.sailor_id)) ||
    (r.user_id && byUser.get(r.user_id)) || {
      key: r.sailor_id ? `s${r.sailor_id}` : `u${r.user_id}`,
      sailorId: r.sailor_id,
      userId: r.user_id,
      name: r.name,
      slug: r.slug,
      gradYear: r.grad_year,
      role: null,
    }
}

/** The people on these rows, once each, by name. */
export function matchPeople(rows: ListRow[], people: HubPerson[]): HubPerson[] {
  const find = personFinder(people)
  const found = new Map(rows.map(find).map((p) => [p.key, p]))
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** A ListRow for each row `l` of a table with a sailor_id and a user_id. */
export const LIST_ROW = `l.sailor_id, COALESCE(l.user_id, s.user_id) AS user_id, s.slug, s.grad_year,
         COALESCE(CONCAT(s.first_name, ' ', s.last_name), u.name) AS name`
export const LIST_ROW_JOINS = `
    LEFT JOIN sailors s ON s.id = l.sailor_id
    LEFT JOIN \`user\` u ON u.id = l.user_id`

/** Pass `conn` inside a transaction. */
export async function listedPeople(table: ListTable, ownerId: number, people: HubPerson[], conn?: Conn): Promise<HubPerson[]> {
  const sql = `SELECT ${LIST_ROW} FROM ${table} l ${LIST_ROW_JOINS} WHERE l.${LISTS[table]} = ?`
  return matchPeople(await (conn ? connQuery<ListRow>(conn, sql, [ownerId]) : query<ListRow>(sql, [ownerId])), people)
}

/** The people these keys stand for. They must be on the team, or `already` on the list being edited. */
export function peopleByKey(keys: string[], people: HubPerson[], already: HubPerson[] = []): HubPerson[] {
  const known = new Map([...already, ...people].map((p) => [p.key, p]))
  return [...new Set(keys)].map((key) => known.get(key) ?? fail(422, "Someone you chose isn't on the team any more. Reload the page."))
}

/** Replace a list. People already on it keep their row, which says when they were added. */
export async function setPeople(conn: Conn, table: ListTable, ownerIds: number[], people: HubPerson[]) {
  const owner = LISTS[table]
  // IN () can't be empty, and no row has 0 or ''.
  const sailors = [0, ...people.flatMap((p) => p.sailorId ?? [])]
  const users = ['', ...people.flatMap((p) => (p.sailorId ? [] : (p.userId ?? [])))]
  await connQuery(
    conn,
    `DELETE FROM ${table} WHERE ${owner} IN (?) AND (sailor_id IS NULL OR sailor_id NOT IN (?)) AND (user_id IS NULL OR user_id NOT IN (?))`,
    [ownerIds, sailors, users],
  )
  const rows = ownerIds.flatMap((id) => people.map((p) => [id, p.sailorId, p.sailorId ? null : p.userId]))
  if (rows.length) {
    await connQuery(conn, `INSERT INTO ${table} (${owner}, sailor_id, user_id) VALUES ? AS new ON DUPLICATE KEY UPDATE ${owner} = new.${owner}`, [rows])
  }
}
