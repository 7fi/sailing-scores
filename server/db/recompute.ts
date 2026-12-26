import type mysql from 'mysql2/promise'
import type { Scoring } from '../../shared/types/api'
import { DIVISIONS, scoreRegatta, type Division, type FinishCode, type ScoringInput } from '../../shared/scoring'

type Queryable = Pick<mysql.Connection, 'query'>

async function rows<T>(conn: Queryable, sql: string, params: unknown[]): Promise<T[]> {
  const [result] = await conn.query(sql, params)
  return result as T[]
}

/** Load one regatta's scoring inputs from the database. */
export async function loadScoringInput(conn: Queryable, regattaId: number): Promise<ScoringInput> {
  const [regatta] = await rows<{ scoring: Scoring; division_count: number; count_all_races: number }>(
    conn,
    'SELECT scoring, division_count, count_all_races FROM regattas WHERE id = ?',
    [regattaId],
  )
  if (!regatta) throw new Error(`Regatta ${regattaId} not found`)
  if (regatta.scoring === 'team') throw new Error(`Regatta ${regattaId} is team racing, which is scored on techscore`)

  const entries = await rows<{ id: number }>(conn, 'SELECT id FROM entries WHERE regatta_id = ? ORDER BY id', [regattaId])
  const races = await rows<{ id: number; division: Division; number: number; status: 'scheduled' | 'sailed' | 'abandoned' }>(
    conn,
    'SELECT id, division, number, status FROM races WHERE regatta_id = ?',
    [regattaId],
  )
  const finishes = await rows<{
    race_id: number
    entry_id: number
    place: number | null
    code: FinishCode | null
    assigned_points: number | null
  }>(
    conn,
    `SELECT f.race_id, f.entry_id, f.place, f.code, f.assigned_points
       FROM finishes f JOIN races r ON r.id = f.race_id
      WHERE r.regatta_id = ?`,
    [regattaId],
  )
  const penalties = await rows<{ entry_id: number; division: Division; points: number }>(
    conn,
    `SELECT p.entry_id, p.division, p.points
       FROM team_penalties p JOIN entries e ON e.id = p.entry_id
      WHERE e.regatta_id = ?`,
    [regattaId],
  )

  return {
    format: regatta.scoring,
    divisions: DIVISIONS.slice(0, regatta.division_count),
    entryIds: entries.map((e) => e.id),
    races,
    finishes: finishes.map((f) => ({
      raceId: f.race_id,
      entryId: f.entry_id,
      place: f.place,
      code: f.code,
      assignedPoints: f.assigned_points,
    })),
    penalties: penalties.map((p) => ({ entryId: p.entry_id, division: p.division, points: p.points })),
    countAllRaces: !!regatta.count_all_races,
  }
}

/**
 * Recompute scores for a regatta and rewrite every derived column and table:
 * finishes.points/explanation, races.counted, entry_results, entry_division_results,
 * regattas.entry_count/races_counted.
 *
 * Call inside a transaction, after any change to entries, races, finishes or penalties.
 */
export async function recomputeRegatta(conn: Queryable, regattaId: number): Promise<void> {
  const input = await loadScoringInput(conn, regattaId)
  const out = scoreRegatta(input)

  // Finishes: clear computed values, then upsert. Boats missing from a scored race get an explicit DNC row.
  await conn.query(
    `UPDATE finishes f JOIN races r ON r.id = f.race_id
        SET f.points = NULL, f.explanation = NULL
      WHERE r.regatta_id = ?`,
    [regattaId],
  )
  if (out.finishes.length) {
    const existing = new Map(input.finishes.map((f) => [`${f.raceId}:${f.entryId}`, f]))
    const values = out.finishes.map((f) => {
      const src = existing.get(`${f.raceId}:${f.entryId}`)
      return [f.raceId, f.entryId, src?.place ?? null, src ? src.code : 'DNC', src?.assignedPoints ?? null, f.points, f.explanation]
    })
    await conn.query(
      `INSERT INTO finishes (race_id, entry_id, place, code, assigned_points, points, explanation)
       VALUES ? AS new
       ON DUPLICATE KEY UPDATE points = new.points, explanation = new.explanation`,
      [values],
    )
  }

  await conn.query('UPDATE races SET counted = FALSE WHERE regatta_id = ?', [regattaId])
  if (out.countedRaceIds.length) {
    await conn.query('UPDATE races SET counted = TRUE WHERE regatta_id = ? AND id IN (?)', [regattaId, out.countedRaceIds])
  }

  await conn.query('DELETE FROM entry_division_results WHERE regatta_id = ?', [regattaId])
  await conn.query('DELETE FROM entry_results WHERE regatta_id = ?', [regattaId])
  if (out.divisionResults.length) {
    await conn.query(
      `INSERT INTO entry_division_results
         (entry_id, division, regatta_id, race_points, penalty_points, points, position, tiebreak_note)
       VALUES ?`,
      [
        out.divisionResults.map((r) => [
          r.entryId,
          r.division,
          regattaId,
          r.racePoints,
          r.penaltyPoints,
          r.points,
          r.rank,
          r.tiebreakNote,
        ]),
      ],
    )
  }
  if (out.entryResults.length) {
    await conn.query(
      'INSERT INTO entry_results (entry_id, regatta_id, points, position, tiebreak_note) VALUES ?',
      [out.entryResults.map((r) => [r.entryId, regattaId, r.points, r.rank, r.tiebreakNote])],
    )
  }

  await conn.query('UPDATE regattas SET entry_count = ?, races_counted = ? WHERE id = ?', [
    input.entryIds.length,
    out.racesCounted,
    regattaId,
  ])
}
