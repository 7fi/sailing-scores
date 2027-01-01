/**
 * Creating and editing regattas: details, hosts, entries, scorers and status.
 * Scores live in scoring.ts. Every write that changes results runs recomputeRegatta in the same transaction.
 */
import type { Division, FinishCode, ScoringFormat } from '../../../shared/scoring'
import { effectiveRotation } from '../../../shared/scoring/rotation'
import type { EntrySailor, ManageOptions, ManageRegatta, RegattaAccess, RegattaType } from '../../../shared/types/api'
import { nextEntryName, nextSlug, slugify } from '../../../shared/utils/slug'
import { techscoreRegatta } from '../../../shared/utils/techscore'
import type { RegattaInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, query, queryOne, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { recomputeRegatta } from '../recompute'
import { finishTeamRounds } from '../recomputeTeam'
import type { RegattaRow } from '../types'
import { standings, summariesByIds } from './regattas'
import { loadRotation } from './rotations'
import { manageTeamRacing } from './teamRacing'
import { renumber } from './teamRaceOrder'
import { entrySailorJson, parseEntrySailor } from './teamRef'

export const FINAL_MESSAGE = 'This regatta is final, so it is locked. An admin can reopen it.'
export const TECHSCORE_MESSAGE = 'This regatta is scored on techscore, and this site copies it. Make the change there.'
const WRONG_FORMAT_MESSAGE = 'This regatta has another format. Reload the page.'

export type FleetRegattaRow = RegattaRow & { scoring: ScoringFormat }
export const isFleetRacing = (row: RegattaRow): row is FleetRegattaRow => row.scoring !== 'team'
/** Team racing copied from techscore has no manage pages. Fleet racing does, for its rotation. */
export const hasManagePages = (row: RegattaRow) => isFleetRacing(row) || !row.source_key

/** The regatta row for a manage URL, or 404. */
export async function regattaBySlug(season: string, slug: string) {
  const row = await queryOne<RegattaRow>(
    `SELECT r.* FROM regattas r JOIN seasons s ON s.id = r.season_id WHERE s.slug = ? AND r.slug = ?`,
    [season, slug],
  )
  if (!row) notFound('Regatta')
  return row
}

/**
 * Lock the regatta row for the rest of the transaction, so concurrent edits to one regatta
 * run one after another, and refuse if it is final or copied from techscore: the sync would overwrite
 * the change the next time the regatta changes there. `allowTechscore` is for what the sync leaves alone.
 * One from the season's schedule is this site's own from here on: the schedule stops setting its details.
 */
export async function lockOpenRegatta(conn: Conn, regattaId: number, { allowFinal = false, allowTechscore = false } = {}) {
  const [row] = await connQuery<RegattaRow>(conn, 'SELECT * FROM regattas WHERE id = ? FOR UPDATE', [regattaId])
  if (!row) notFound('Regatta')
  if (row.source_key && !allowTechscore) fail(409, TECHSCORE_MESSAGE)
  if (row.status === 'final' && !allowFinal) fail(409, FINAL_MESSAGE)
  if (!row.source_key) {
    await connExec(
      conn,
      'UPDATE regatta_schedules s JOIN regattas r ON r.id = s.regatta_id SET s.owned = FALSE, r.hidden_at = NULL WHERE s.regatta_id = ? AND s.owned',
      [regattaId],
    )
  }
  return row
}

/** The same, for what only fleet racing has: divisions, finishes, points off a division and a sail rotation. */
export async function lockFleetRegatta(conn: Conn, regattaId: number, options?: Parameters<typeof lockOpenRegatta>[2]) {
  const row = await lockOpenRegatta(conn, regattaId, options)
  if (!isFleetRacing(row)) fail(409, WRONG_FORMAT_MESSAGE)
  return row
}

/** The same, for what only team racing has: rounds, races between teams, and wins off a record. */
export async function lockTeamRegatta(conn: Conn, regattaId: number) {
  const row = await lockOpenRegatta(conn, regattaId)
  if (isFleetRacing(row)) fail(409, WRONG_FORMAT_MESSAGE)
  return row
}

export async function manageOptions(): Promise<ManageOptions> {
  const [venues, boatClasses, teams] = await Promise.all([
    query<{ id: number; name: string; city: string | null }>('SELECT id, name, city FROM venues ORDER BY name'),
    query<{ id: number; name: string; crewCount: number }>(
      'SELECT id, name, crew_count AS crewCount FROM boat_classes ORDER BY name',
    ),
    query<{ id: number; slug: string; schoolName: string; conference: string | null }>(
      `SELECT t.id, t.slug, t.school_name AS schoolName, c.abbreviation AS conference
         FROM teams t LEFT JOIN conferences c ON c.id = t.conference_id
        ORDER BY t.school_name`,
    ),
  ])
  return { venues, boatClasses, teams }
}

/** Everything the manage pages show. Scorer emails only go to people who can score. */
export async function manageRegatta(row: RegattaRow, access: RegattaAccess): Promise<ManageRegatta> {
  const id = row.id
  const [hosts, entries, scorers, races, finishes, penalties, table, summary] = await Promise.all([
    query<{ team_id: number }>('SELECT team_id FROM regatta_hosts WHERE regatta_id = ? ORDER BY team_id', [id]),
    query<{ id: number; name: string; team_id: number; slug: string; school_name: string; sailor: EntrySailor | string | null }>(
      `SELECT e.id, e.name, t.id AS team_id, t.slug, t.school_name, ${entrySailorJson('s')} AS sailor
         FROM entries e JOIN teams t ON t.id = e.team_id LEFT JOIN sailors s ON s.id = e.sailor_id
        WHERE e.regatta_id = ? ORDER BY t.school_name, e.name`,
      [id],
    ),
    access.score
      ? query<{ userId: string; name: string; email: string }>(
          `SELECT u.id AS userId, u.name, u.email
             FROM regatta_scorers s JOIN \`user\` u ON u.id = s.user_id
            WHERE s.regatta_id = ? ORDER BY u.name`,
          [id],
        )
      : Promise.resolve([]),
    query<{ division: Division; number: number; counted: 0 | 1 }>(
      'SELECT division, number, counted FROM races WHERE regatta_id = ? ORDER BY number, division',
      [id],
    ),
    query<{
      division: Division
      number: number
      entry_id: number
      place: number | null
      code: FinishCode | null
      assigned_points: number | null
      points: number | null
    }>(
      `SELECT r.division, r.number, f.entry_id, f.place, f.code, f.assigned_points, f.points
         FROM finishes f JOIN races r ON r.id = f.race_id
        WHERE r.regatta_id = ?`,
      [id],
    ),
    query<{ id: number; entry_id: number; division: Division; type: string; points: number; comment: string | null }>(
      `SELECT p.id, p.entry_id, p.division, p.type, p.points, p.comment
         FROM team_penalties p JOIN entries e ON e.id = p.entry_id
        WHERE e.regatta_id = ? ORDER BY p.created_at, p.id`,
      [id],
    ),
    standings(id),
    summariesByIds([id]),
  ])
  const [rotation, teamRacing] = isFleetRacing(row)
    ? [await loadRotation({ id, divisionCount: row.division_count, scoring: row.scoring }, entries.map((e) => e.id)), null]
    : [effectiveRotation(null, [], row.division_count, false), await manageTeamRacing(row)]
  return {
    regatta: summary.get(id)!,
    access,
    techscoreUrl: row.source_key ? techscoreRegatta(row.source_key) : null,
    details: {
      name: row.name,
      startDate: row.start_date,
      endDate: row.end_date,
      venueId: row.venue_id,
      boatClassId: row.boat_class_id,
      scoring: row.scoring,
      divisionCount: row.division_count,
      singlehanded: !!row.singlehanded,
      participant: row.participant,
      type: row.type as RegattaType,
      hostTeamIds: hosts.map((h) => h.team_id),
    },
    finalizedAt: row.finalized_at ? new Date(row.finalized_at).toISOString() : null,
    entries: entries.map((e) => ({
      id: e.id,
      name: e.name,
      team: { id: e.team_id, slug: e.slug, schoolName: e.school_name },
      ...(row.singlehanded ? { sailor: parseEntrySailor(e.sailor) } : {}),
    })),
    scorers,
    races: races.map((r) => ({ division: r.division, number: r.number, counted: !!r.counted })),
    finishes: finishes.map((f) => ({
      division: f.division,
      number: f.number,
      entryId: f.entry_id,
      place: f.place,
      code: f.code,
      assignedPoints: f.assigned_points,
      points: f.points,
    })),
    penalties: penalties.map((p) => ({
      id: p.id,
      entryId: p.entry_id,
      division: p.division,
      type: p.type,
      points: p.points,
      comment: p.comment,
    })),
    standings: table,
    rotation,
    teamRacing,
  }
}

// ---------------------------------------------------------------- details

async function seasonFor(conn: Conn, date: string) {
  const [season] = await connQuery<{ id: number; slug: string; name: string }>(
    conn,
    'SELECT id, slug, name FROM seasons WHERE start_date <= ? AND end_date >= ?',
    [date, date],
  )
  if (!season) fail(422, `No season covers ${date}. An admin can add the season first.`)
  return season
}

async function checkReferences(conn: Conn, input: RegattaInput) {
  const [counts] = await connQuery<{ venues: number; classes: number; teams: number }>(
    conn,
    `SELECT (SELECT COUNT(*) FROM venues WHERE id = ?) AS venues,
            (SELECT COUNT(*) FROM boat_classes WHERE id = ?) AS classes,
            (SELECT COUNT(*) FROM teams WHERE id IN (?)) AS teams`,
    [input.venueId ?? 0, input.boatClassId ?? 0, input.hostTeamIds],
  )
  if (input.venueId && !counts!.venues) fail(422, 'That venue does not exist.')
  if (input.boatClassId && !counts!.classes) fail(422, 'That boat class does not exist.')
  if (counts!.teams !== new Set(input.hostTeamIds).size) fail(422, 'A host team does not exist.')
}

async function setHosts(conn: Conn, regattaId: number, teamIds: number[]) {
  await connExec(conn, 'DELETE FROM regatta_hosts WHERE regatta_id = ?', [regattaId])
  await connExec(conn, 'INSERT INTO regatta_hosts (regatta_id, team_id) VALUES ?', [
    [...new Set(teamIds)].map((t) => [regattaId, t]),
  ])
}

const detailColumns = (input: RegattaInput) => [
  input.name,
  input.startDate,
  input.endDate,
  input.venueId,
  input.boatClassId,
  input.scoring,
  input.divisionCount,
  input.singlehanded,
  input.participant,
  input.type,
]

/**
 * Create a regatta in the season its start date falls in. The creator becomes a scorer.
 * Non-admins must host it with at least one team they manage.
 */
export function createRegatta(input: RegattaInput, userId: string, isAdmin: boolean, managedTeamIds: number[]) {
  if (!isAdmin && !input.hostTeamIds.some((t) => managedTeamIds.includes(t))) {
    fail(403, 'Host the regatta with a team you manage.')
  }
  return withTransaction(async (conn) => {
    await checkReferences(conn, input)
    const season = await seasonFor(conn, input.startDate)
    const base = slugify(input.name) || 'regatta'
    const taken = await connQuery<{ slug: string }>(
      conn,
      'SELECT slug FROM regattas WHERE season_id = ? AND slug LIKE ? FOR UPDATE',
      [season.id, `${base}%`],
    )
    const slug = nextSlug(base, taken.map((t) => t.slug))
    const result = await connExec(
      conn,
      `INSERT INTO regattas (name, start_date, end_date, venue_id, boat_class_id, scoring, division_count,
                             singlehanded, participant, type, season_id, slug, created_by, made_here)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
      [...detailColumns(input), season.id, slug, userId],
    )
    await setHosts(conn, result.insertId, input.hostTeamIds)
    await connExec(conn, 'INSERT INTO regatta_scorers (regatta_id, user_id) VALUES (?, ?)', [result.insertId, userId])
    return { season: season.slug, slug }
  })
}

/**
 * Change a regatta's details. The URL (season and slug) stays the same, so the new start date
 * must fall in the same season; how it's scored and its divisions can't change once races exist (or, in
 * team racing, rounds).
 */
export function updateRegatta(regattaId: number, input: RegattaInput) {
  return withTransaction(async (conn) => {
    const row = await lockOpenRegatta(conn, regattaId)
    await checkReferences(conn, input)
    const season = await seasonFor(conn, input.startDate)
    if (season.id !== row.season_id) fail(422, `Those dates fall in ${season.name}. A regatta can't move to another season.`)
    if (input.scoring !== row.scoring || input.divisionCount !== row.division_count || input.singlehanded !== !!row.singlehanded) {
      const [found] = await connQuery<{ races: number; rounds: number }>(
        conn,
        `SELECT (SELECT COUNT(*) FROM races WHERE regatta_id = ?) AS races, (SELECT COUNT(*) FROM team_rounds WHERE regatta_id = ?) AS rounds`,
        [regattaId, regattaId],
      )
      if (found!.rounds) fail(409, 'Scoring is fixed once a team race has rounds. Delete the rounds first.')
      if (found!.races) fail(409, 'Scoring and divisions are fixed once races are scored. Delete the races first.')
      if (!input.singlehanded) await connExec(conn, 'UPDATE entries SET sailor_id = NULL WHERE regatta_id = ?', [regattaId])
    }
    await connExec(
      conn,
      `UPDATE regattas SET name = ?, start_date = ?, end_date = ?, venue_id = ?, boat_class_id = ?, scoring = ?,
                           division_count = ?, singlehanded = ?, participant = ?, type = ?
        WHERE id = ?`,
      [...detailColumns(input), regattaId],
    )
    await setHosts(conn, regattaId, input.hostTeamIds)
    await recomputeRegatta(conn, regattaId)
  })
}

export function deleteRegatta(regattaId: number) {
  return withTransaction(async (conn) => {
    const row = await lockOpenRegatta(conn, regattaId)
    if (!row.made_here && (await connQuery(conn, 'SELECT 1 FROM regatta_schedules WHERE regatta_id = ? AND gone_at IS NULL', [regattaId])).length) {
      fail(409, "This regatta is on the season's schedule, which would add it again. It goes when it's taken off there.")
    }
    await connExec(conn, 'DELETE FROM regattas WHERE id = ?', [regattaId])
  })
}

/**
 * Finalize (scorers) or reopen (admins). Finalizing needs at least one counted race. A round of team racing with
 * races left to sail is over then, which can take it out of the records (PR 25(c)).
 */
export function setRegattaFinal(regattaId: number, final: boolean) {
  return withTransaction(async (conn) => {
    const row = await lockOpenRegatta(conn, regattaId, { allowFinal: true })
    if (final) {
      if (row.status === 'final') return
      const team = !isFleetRacing(row)
      if (!row.races_counted) fail(409, team ? 'Score at least one race before finalizing.' : 'Score at least one race in every division before finalizing.')
      if (team) await finishTeamRounds(conn, regattaId)
      await connExec(conn, "UPDATE regattas SET status = 'final', finalized_at = NOW() WHERE id = ?", [regattaId])
    } else {
      if (row.status !== 'final') return
      await connExec(conn, "UPDATE regattas SET status = 'in_progress', finalized_at = NULL WHERE id = ?", [regattaId])
    }
  })
}

// ---------------------------------------------------------------- entries

export function addEntry(regattaId: number, teamId: number) {
  return withTransaction(async (conn) => {
    await lockOpenRegatta(conn, regattaId)
    const [team] = await connQuery<{ nickname: string }>(conn, 'SELECT nickname FROM teams WHERE id = ?', [teamId])
    if (!team) fail(422, 'That team does not exist.')
    const names = await connQuery<{ name: string }>(conn, 'SELECT name FROM entries WHERE regatta_id = ? AND team_id = ?', [
      regattaId,
      teamId,
    ])
    await connExec(conn, 'INSERT INTO entries (regatta_id, team_id, name) VALUES (?, ?, ?)', [
      regattaId,
      teamId,
      nextEntryName(team.nickname, names.map((n) => n.name)),
    ])
    await recomputeRegatta(conn, regattaId)
  })
}

/** Remove an entry with its finishes, penalties and RP. In team racing its opponents would lose theirs, so only before it has raced. */
export function removeEntry(regattaId: number, entryId: number) {
  return withTransaction(async (conn) => {
    const row = await lockOpenRegatta(conn, regattaId)
    const [raced] = await connQuery<{ n: number }>(
      conn,
      'SELECT COUNT(*) AS n FROM team_races WHERE regatta_id = ? AND result IS NOT NULL AND ? IN (entry1_id, entry2_id)',
      [regattaId, entryId],
    )
    if (raced!.n) fail(409, 'This team has raced. Clear the results of its races first.')
    const result = await connExec(conn, 'DELETE FROM entries WHERE id = ? AND regatta_id = ?', [entryId, regattaId])
    if (!result.affectedRows) notFound('Entry')
    if (!isFleetRacing(row)) await renumber(conn, regattaId)
    await recomputeRegatta(conn, regattaId)
  })
}

// ---------------------------------------------------------------- scorers

export async function addScorer(regattaId: number, email: string) {
  const user = await queryOne<{ id: string }>('SELECT id FROM `user` WHERE email = ?', [email])
  if (!user) fail(422, 'No account uses that email. Ask them to sign up first.')
  await query('INSERT IGNORE INTO regatta_scorers (regatta_id, user_id) VALUES (?, ?)', [regattaId, user.id])
}

export async function removeScorer(regattaId: number, userId: string) {
  await query('DELETE FROM regatta_scorers WHERE regatta_id = ? AND user_id = ?', [regattaId, userId])
}
