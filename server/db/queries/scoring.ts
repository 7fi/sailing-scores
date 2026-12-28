/**
 * Score entry: finishes per race, team penalties and RP. Each write locks the regatta,
 * refuses if it is final, and recomputes results in the same transaction.
 */
import { DIVISIONS, type Division } from '../../../shared/scoring'
import type { LastLineup, ManageEntrySailors, ManageRp, RegattaAccess } from '../../../shared/types/api'
import { isBlankFinish, validateRaceFinishes } from '../../../shared/validation/finishes'
import { inTwoBoats, lineupWarnings, validateRp, type AlsoSailing } from '../../../shared/validation/rp'
import type { PenaltyInput, RaceInput, RpInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, query, queryOne, withTransaction, type Conn } from '../../utils/db'
import { fail, rejectIf } from '../../utils/http'
import { notFound } from '../../utils/params'
import { recomputeRegatta } from '../recompute'
import { list } from '../statements'
import type { RegattaRow, SeasonRow } from '../types'
import { lineupForRp } from './hubLineups'
import { isFleetRacing, lockFleetRegatta, lockOpenRegatta } from './manageRegattas'
import { notOnRoster } from './rosters'

const regattaDivisions = (row: RegattaRow) => DIVISIONS.slice(0, row.division_count) as Division[]

export async function entryIdsOf(conn: Conn, regattaId: number) {
  const rows = await connQuery<{ id: number }>(conn, 'SELECT id FROM entries WHERE regatta_id = ?', [regattaId])
  return rows.map((r) => r.id)
}

/** Scheduled until the first race is scored, then in progress (final is set by hand). */
export async function syncStatus(conn: Conn, regattaId: number) {
  await connExec(
    conn,
    `UPDATE regattas
        SET status = IF(EXISTS(SELECT 1 FROM races WHERE regatta_id = ? AND status = 'sailed'), 'in_progress', 'scheduled')
      WHERE id = ? AND status <> 'final'`,
    [regattaId, regattaId],
  )
}

/**
 * Save one race's finishes, replacing what was there. Standard scoring saves one division's race;
 * combined saves every division's race with that number. Races are created on first save.
 */
export function saveRace(regattaId: number, input: RaceInput) {
  return withTransaction(async (conn) => {
    const row = await lockFleetRegatta(conn, regattaId)
    const all = regattaDivisions(row)
    const divisions = row.scoring === 'combined' ? all : input.division ? [input.division] : []
    if (!divisions.length) fail(422, 'Choose a division.')
    if (!divisions.every((d) => all.includes(d))) fail(422, `Division ${input.division} is not part of this regatta.`)

    const entryIds = await entryIdsOf(conn, regattaId)
    if (!entryIds.length) fail(422, 'Add teams before scoring races.')
    rejectIf(
      validateRaceFinishes(input.finishes, { format: row.scoring, entryIds, divisionCount: all.length, divisions }),
    )

    const raceIds = new Map<Division, number>()
    for (const d of divisions) {
      // LAST_INSERT_ID(id) makes insertId the existing row's id on a duplicate.
      const result = await connExec(
        conn,
        `INSERT INTO races (regatta_id, division, number, status) VALUES (?, ?, ?, 'sailed')
         ON DUPLICATE KEY UPDATE status = 'sailed', id = LAST_INSERT_ID(id)`,
        [regattaId, d, input.number],
      )
      raceIds.set(d, result.insertId)
    }
    await connExec(conn, 'DELETE FROM finishes WHERE race_id IN (?)', [[...raceIds.values()]])
    const values = input.finishes
      .filter((f) => !isBlankFinish(f))
      .map((f) => [raceIds.get(f.division), f.entryId, f.place, f.code, f.assignedPoints])
    await connExec(conn, 'INSERT INTO finishes (race_id, entry_id, place, code, assigned_points) VALUES ?', [values])
    if (row.singlehanded) await recordSinglehanded(conn, regattaId)

    await recomputeRegatta(conn, regattaId)
    await syncStatus(conn, regattaId)
  })
}

/** Delete a race (every division's, in combined scoring) with its finishes and RP. */
export function deleteRace(regattaId: number, number: number, division: Division | null) {
  return withTransaction(async (conn) => {
    const row = await lockFleetRegatta(conn, regattaId)
    const divisions = row.scoring === 'combined' ? regattaDivisions(row) : division ? [division] : []
    if (!divisions.length) fail(422, 'Choose a division.')
    const result = await connExec(conn, 'DELETE FROM races WHERE regatta_id = ? AND number = ? AND division IN (?)', [
      regattaId,
      number,
      divisions,
    ])
    if (!result.affectedRows) notFound('Race')
    await recomputeRegatta(conn, regattaId)
    await syncStatus(conn, regattaId)
  })
}

// ---------------------------------------------------------------- penalties

export function addPenalty(regattaId: number, input: PenaltyInput) {
  return withTransaction(async (conn) => {
    const row = await lockFleetRegatta(conn, regattaId)
    if (!regattaDivisions(row).includes(input.division)) fail(422, `Division ${input.division} is not part of this regatta.`)
    if (!(await entryIdsOf(conn, regattaId)).includes(input.entryId)) fail(422, 'That team is not in this regatta.')
    await connExec(conn, 'INSERT INTO team_penalties (entry_id, division, type, points, comment) VALUES (?, ?, ?, ?, ?)', [
      input.entryId,
      input.division,
      input.type,
      input.points,
      input.comment || null,
    ])
    await recomputeRegatta(conn, regattaId)
  })
}

export function removePenalty(regattaId: number, penaltyId: number) {
  return withTransaction(async (conn) => {
    await lockFleetRegatta(conn, regattaId)
    const result = await connExec(
      conn,
      `DELETE p FROM team_penalties p JOIN entries e ON e.id = p.entry_id WHERE p.id = ? AND e.regatta_id = ?`,
      [penaltyId, regattaId],
    )
    if (!result.affectedRows) notFound('Penalty')
    await recomputeRegatta(conn, regattaId)
  })
}

// ---------------------------------------------------------------- RP

async function entryWithTeam(regattaId: number, entryId: number) {
  const entry = await queryOne<{ id: number; name: string; team_id: number; slug: string; school_name: string }>(
    `SELECT e.id, e.name, t.id AS team_id, t.slug, t.school_name
       FROM entries e JOIN teams t ON t.id = e.team_id
      WHERE e.id = ? AND e.regatta_id = ?`,
    [entryId, regattaId],
  )
  if (!entry) notFound('Entry')
  return entry
}

/** The team's roster for the regatta's season: the sailors who may appear in this entry's RP. */
function seasonRoster(teamId: number, seasonId: number) {
  return query<{ id: number; first_name: string; last_name: string; grad_year: number | null }>(
    `SELECT s.id, s.first_name, s.last_name, s.grad_year
       FROM roster_entries re JOIN sailors s ON s.id = re.sailor_id
      WHERE re.team_id = ? AND re.season_id = ?
      ORDER BY s.last_name, s.first_name`,
    [teamId, seasonId],
  )
}

const seasonOf = async (row: RegattaRow) => (await queryOne<SeasonRow>('SELECT id, slug, name, start_date, end_date FROM seasons WHERE id = ?', [row.season_id]))!

/**
 * Who sailed for the team at its last regatta before this one with as many divisions, of the same kind: a women's
 * lineup is no use at a coed regatta, or a team race's at a fleet race.
 */
async function lastLineup(row: RegattaRow, entry: { team_id: number; name: string }): Promise<LastLineup | null> {
  const last = await queryOne<{ entry_id: number; name: string; start_date: string; end_date: string }>(
    `SELECT e.id AS entry_id, r.name, r.start_date, r.end_date
       FROM entries e JOIN regattas r ON r.id = e.regatta_id
      WHERE e.team_id = ? AND r.start_date < ? AND r.division_count = ? AND r.participant = ? AND r.singlehanded = 0
        AND (r.scoring = 'team') = ? AND EXISTS(SELECT 1 FROM rp_entries rp WHERE rp.entry_id = e.id)
      ORDER BY r.start_date DESC, e.name = ? DESC, r.id DESC, e.name
      LIMIT 1`,
    [entry.team_id, row.start_date, row.division_count, row.participant, !isFleetRacing(row), entry.name],
  )
  if (!last) return null
  const lines = await query<LastLineup['lines'][number]>(
    `SELECT ra.division, rp.role, rp.sailor_id AS sailorId, CONCAT(s.first_name, ' ', s.last_name) AS name, COUNT(*) AS races
       FROM rp_entries rp JOIN races ra ON ra.id = rp.race_id JOIN sailors s ON s.id = rp.sailor_id
      WHERE rp.entry_id = ?
      GROUP BY ra.division, rp.role, rp.sailor_id
      ORDER BY races DESC, MIN(ra.number), rp.sailor_id`,
    [last.entry_id],
  )
  return { regatta: { name: last.name, startDate: last.start_date, endDate: last.end_date }, lines }
}

/** Which of these sailors are down for another boat at the regatta, or for another regatta on the same days. */
async function alsoSailing(row: RegattaRow, entryId: number, sailorIds: number[]): Promise<AlsoSailing[]> {
  if (!sailorIds.length) return []
  const rows = await query<{ sailor_id: number; regatta_id: number; entry: string; regatta: string }>(
    `SELECT DISTINCT rp.sailor_id, r.id AS regatta_id, e.name AS entry, r.name AS regatta, r.start_date
       FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
      WHERE rp.sailor_id IN (?) AND e.id <> ? AND r.start_date <= ? AND r.end_date >= ?
      ORDER BY r.start_date, r.id, e.name`,
    [sailorIds, entryId, row.end_date, row.start_date],
  )
  return rows.map((r) => ({ sailorId: r.sailor_id, ...(r.regatta_id === row.id ? { entry: r.entry } : { regatta: r.regatta }) }))
}

/** The races an entry's sailors can be in: every one sailed, or in team racing the ones it was in. */
const racesSailed = (row: RegattaRow, entryId: number) =>
  query<{ id: number; division: Division; number: number }>(
    `SELECT id, division, number FROM races ra
      WHERE regatta_id = ? AND status = 'sailed'
        ${isFleetRacing(row) ? '' : `AND EXISTS(SELECT 1 FROM team_races x WHERE x.regatta_id = ra.regatta_id AND x.number = ra.number AND ? IN (x.entry1_id, x.entry2_id))`}
      ORDER BY number`,
    [row.id, entryId],
  )

async function crewCountOf(row: RegattaRow) {
  if (row.singlehanded) return 0
  if (!row.boat_class_id) return null
  const cls = await queryOne<{ crew_count: number }>('SELECT crew_count FROM boat_classes WHERE id = ?', [row.boat_class_id])
  return cls?.crew_count ?? null
}

export async function manageRp(row: RegattaRow, entryId: number, userId: string): Promise<ManageRp> {
  const entry = await entryWithTeam(row.id, entryId)
  const [roster, teammates, last, lineup, races, rp, crewCount] = await Promise.all([
    seasonRoster(entry.team_id, row.season_id),
    seasonOf(row).then((season) => notOnRoster(entry.team_id, season)),
    lastLineup(row, entry),
    lineupForRp(userId, row.id, entryId),
    racesSailed(row, entryId),
    query<{ division: Division; sailor_id: number; role: 'skipper' | 'crew'; races: string }>(
      `SELECT ra.division, rp.sailor_id, rp.role, GROUP_CONCAT(ra.number ORDER BY ra.number) AS races
         FROM rp_entries rp JOIN races ra ON ra.id = rp.race_id
        WHERE rp.entry_id = ?
        GROUP BY ra.division, rp.sailor_id, rp.role
        ORDER BY ra.division, rp.role DESC, MIN(ra.number)`,
      [entryId],
    ),
    crewCountOf(row),
  ])
  const others = teammates.filter((s) => !s.left)
  const byDivision: ManageRp['races'] = {}
  for (const r of races) (byDivision[r.division] ??= []).push(r.number)
  const lines: ManageRp['lines'] = {}
  for (const r of rp) {
    ;(lines[r.division] ??= []).push({ sailorId: r.sailor_id, role: r.role, races: r.races.split(',').map(Number) })
  }
  return {
    entry: { id: entry.id, name: entry.name, team: { slug: entry.slug, schoolName: entry.school_name } },
    crewCount,
    races: byDivision,
    roster: roster.map((s) => ({ id: s.id, name: `${s.first_name} ${s.last_name}`, gradYear: s.grad_year })),
    others: others.map(({ id, name, gradYear }) => ({ id, name, gradYear })),
    last,
    lineup,
    lines,
    elsewhere: await alsoSailing(row, entryId, [...roster, ...others].map((s) => s.id)),
  }
}

/**
 * Replace an entry's RP. Each division is checked against the roster, the races sailed and the
 * boat's crew count, and no sailor may be in two boats in the same race. In team racing the divisions
 * are the team's three boats. A lineup that breaks the
 * rules on substitutions is only saved if the user has confirmed it. The team's own sailors who weren't on the
 * season's roster are put on it: they sailed, and the same people edit both.
 */
export function saveRp(regattaId: number, entryId: number, input: RpInput) {
  return withTransaction(async (conn) => {
    const row = await lockOpenRegatta(conn, regattaId)
    const entry = await entryWithTeam(regattaId, entryId)
    const divisions = regattaDivisions(row)
    const teamRacing = !isFleetRacing(row)
    const chosen = [...new Set(Object.values(input.divisions).flatMap((lines) => lines.map((l) => l.sailorId)))]
    const [roster, teammates, races, crewCount] = await Promise.all([
      seasonRoster(entry.team_id, row.season_id),
      query<{ id: number; first_name: string; last_name: string }>('SELECT id, first_name, last_name FROM sailors WHERE team_id = ? AND id IN (?)', [entry.team_id, list(chosen)]),
      racesSailed(row, entryId),
      crewCountOf(row),
    ])
    const names = new Map([...roster, ...teammates].map((s) => [s.id, `${s.first_name} ${s.last_name}`]))
    const numberOf = new Map(races.map((r) => [r.id, r.number]))

    const errors: string[] = []
    const rows: [number, number, number, 'skipper' | 'crew'][] = []
    for (const [division, lines = []] of Object.entries(input.divisions) as [Division, RpInput['divisions'][Division]][]) {
      if (!divisions.includes(division)) {
        errors.push(`Division ${division} is not part of this regatta.`)
        continue
      }
      const raceIds = new Map(races.filter((r) => r.division === division).map((r) => [r.number, r.id]))
      const problems = validateRp(lines, {
        raceNumbers: [...raceIds.keys()],
        crewCount: crewCount ?? Number.POSITIVE_INFINITY,
        roster: names,
        teamRacing,
      })
      errors.push(...problems.map((p) => (divisions.length > 1 ? `${division}: ${p}` : p)))
      for (const line of lines) {
        for (const n of line.races) {
          const raceId = raceIds.get(n)
          if (raceId) rows.push([raceId, entryId, line.sailorId, line.role])
        }
      }
    }
    if (teamRacing) errors.push(...inTwoBoats(input.divisions, names))
    rejectIf(errors)

    if (rows.length) {
      const clashes = await connQuery<{ sailor_id: number; division: Division; number: number; entry_name: string }>(
        conn,
        `SELECT rp.sailor_id, ra.division, ra.number, e.name AS entry_name
           FROM rp_entries rp JOIN races ra ON ra.id = rp.race_id JOIN entries e ON e.id = rp.entry_id
          WHERE rp.entry_id <> ? AND ra.regatta_id = ? AND ${teamRacing ? '(ra.number, rp.sailor_id)' : '(rp.race_id, rp.sailor_id)'} IN (?)
          ORDER BY ra.number, ra.division`,
        [entryId, regattaId, rows.map((r) => [teamRacing ? numberOf.get(r[0]) : r[0], r[2]])],
      )
      rejectIf(
        clashes.map(
          (c) => `${names.get(c.sailor_id)} already sailed race ${teamRacing ? '' : c.division}${c.number} for ${c.entry_name}.`,
        ),
      )
    }

    if (!input.confirmed) {
      const elsewhere = await alsoSailing(row, entryId, [...new Set(rows.map((r) => r[2]))])
      const lineup = teamRacing ? { A: Object.values(input.divisions).flat() } : input.divisions
      rejectIf(lineupWarnings(lineup, { roster: names, combined: row.scoring === 'combined', elsewhere }))
    }

    await connExec(conn, 'DELETE FROM rp_entries WHERE entry_id = ?', [entryId])
    if (!rows.length) return
    await connExec(conn, 'INSERT INTO rp_entries (race_id, entry_id, sailor_id, role) VALUES ?', [rows])
    const sailed = [...new Set(rows.map((r) => r[2]))]
    await connExec(conn, 'INSERT IGNORE INTO roster_entries (team_id, season_id, sailor_id) VALUES ?', [sailed.map((id) => [entry.team_id, row.season_id, id])])
  })
}

// ---------------------------------------------------------------- singlehanded

/** At a singlehanded regatta each entry's sailor sails every race, so the RP follows from who they are. */
async function recordSinglehanded(conn: Conn, regattaId: number) {
  await connExec(
    conn,
    `INSERT INTO rp_entries (race_id, entry_id, sailor_id, role)
     SELECT ra.id, e.id, e.sailor_id, 'skipper'
       FROM entries e JOIN races ra ON ra.regatta_id = e.regatta_id AND ra.status = 'sailed'
      WHERE e.regatta_id = ? AND e.sailor_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM rp_entries rp WHERE rp.race_id = ra.id AND rp.entry_id = e.id)`,
    [regattaId],
  )
}

/** A singlehanded regatta's scorers can name every sailor, and a team's managers their own. */
export const mayNameSailor = (access: RegattaAccess, entryId: number) => access.score || access.rpEntryIds.includes(entryId)

export async function manageEntrySailors(row: RegattaRow, access: RegattaAccess): Promise<ManageEntrySailors> {
  const all = await query<{ id: number; name: string; sailor_id: number | null; team_id: number; slug: string; school_name: string }>(
    `SELECT e.id, e.name, e.sailor_id, t.id AS team_id, t.slug, t.school_name
       FROM entries e JOIN teams t ON t.id = e.team_id
      WHERE e.regatta_id = ? ORDER BY t.school_name, e.name`,
    [row.id],
  )
  const entries = all.filter((e) => mayNameSailor(access, e.id))
  const teams = new Map(entries.map((e) => [e.team_id, e.slug]))
  const rosters = await Promise.all(
    [...teams].map(async ([id, slug]) => {
      const roster = await seasonRoster(id, row.season_id)
      return [slug, roster.map((s) => ({ id: s.id, name: `${s.first_name} ${s.last_name}`, gradYear: s.grad_year }))] as const
    }),
  )
  return {
    entries: entries.map((e) => ({ id: e.id, name: e.name, team: { slug: e.slug, schoolName: e.school_name }, sailorId: e.sailor_id })),
    rosters: Object.fromEntries(rosters),
  }
}

/** Say who an entry at a singlehanded regatta is, in the races already sailed too. Null takes the name off. */
export function setEntrySailor(regattaId: number, entryId: number, sailorId: number | null) {
  return withTransaction(async (conn) => {
    const row = await lockOpenRegatta(conn, regattaId)
    if (!row.singlehanded) fail(409, "This regatta isn't singlehanded, so its sailors go in the RP.")
    const entry = await entryWithTeam(regattaId, entryId)
    if (sailorId != null) {
      const sailor = (await seasonRoster(entry.team_id, row.season_id)).find((s) => s.id === sailorId)
      if (!sailor) fail(422, `That sailor is not on ${entry.school_name}'s roster this season.`)
      const [other] = await connQuery<{ name: string }>(
        conn,
        'SELECT name FROM entries WHERE regatta_id = ? AND sailor_id = ? AND id <> ?',
        [regattaId, sailorId, entryId],
      )
      if (other) fail(422, `${sailor.first_name} ${sailor.last_name} is already entered as ${other.name}.`)
    }
    await connExec(conn, 'UPDATE entries SET sailor_id = ? WHERE id = ?', [sailorId, entryId])
    await connExec(conn, 'DELETE FROM rp_entries WHERE entry_id = ?', [entryId])
    await recordSinglehanded(conn, regattaId)
  })
}
