/**
 * Writing a regatta's results (entry_results and entry_division_results). They're worked out again on every
 * save and sync, mostly to the same answer, so a row that comes out the same keeps its `computed_at`: that way
 * it says when the scores last changed, which live regatta pages show (scoresChangedAt in queries/regattas.ts).
 */
import type { Division } from '../../shared/scoring/types'
import type { TeamRecord } from '../../shared/types/api'
import type { Statement } from './statements'

export interface EntryResult {
  entryId: number
  position: number
  tiebreakNote: string | null
  /** Fleet racing. */
  points?: number
  /** Team racing. */
  record?: TeamRecord
  group?: number
}

export interface DivisionResult {
  entryId: number
  division: Division
  racePoints: number
  penaltyPoints: number
  points: number
  position: number
  tiebreakNote: string | null
}

/** Make `table` hold these rows and no others of the regatta. `keys` are the columns that identify a row. */
function replaceRows(table: string, regattaId: number, keys: string[], values: string[], rows: unknown[][]): Statement[] {
  if (!rows.length) return [[`DELETE FROM ${table} WHERE regatta_id = ?`, [regattaId]]]
  const same = values.map((c) => `${table}.${c} <=> new.${c}`).join(' AND ')
  return [
    [
      `DELETE FROM ${table} WHERE regatta_id = ? AND (${keys.join(', ')}) NOT IN (?)`,
      [regattaId, rows.map((r) => (keys.length > 1 ? r.slice(0, keys.length) : r[0]))],
    ],
    // MySQL assigns from left to right, so computed_at goes before the values it's compared by.
    [
      `INSERT INTO ${table} (${[...keys, ...values, 'regatta_id'].join(', ')}) VALUES ? AS new
       ON DUPLICATE KEY UPDATE
         computed_at = IF(${same}, ${table}.computed_at, CURRENT_TIMESTAMP),
         ${values.map((c) => `${c} = new.${c}`).join(', ')}`,
      [rows.map((r) => [...r, regattaId])],
    ],
  ]
}

export const entryResultStatements = (regattaId: number, results: EntryResult[]): Statement[] =>
  replaceRows(
    'entry_results',
    regattaId,
    ['entry_id'],
    ['position', 'tiebreak_note', 'points', 'wins', 'losses', 'ties', 'rank_group'],
    results.map((r) => [
      r.entryId,
      r.position,
      r.tiebreakNote?.slice(0, 255) ?? null,
      r.points ?? null,
      r.record?.wins ?? null,
      r.record?.losses ?? null,
      r.record?.ties ?? null,
      r.group ?? null,
    ]),
  )

export const divisionResultStatements = (regattaId: number, results: DivisionResult[]): Statement[] =>
  replaceRows(
    'entry_division_results',
    regattaId,
    ['entry_id', 'division'],
    ['race_points', 'penalty_points', 'points', 'position', 'tiebreak_note'],
    results.map((r) => [r.entryId, r.division, r.racePoints, r.penaltyPoints, r.points, r.position, r.tiebreakNote]),
  )
