/** Sail rotations: read (public and manage pages) and save (scorers). See shared/scoring/rotation.ts. */
import { effectiveRotation, type Rotation, type StoredRotation } from '../../../shared/scoring/rotation'
import { DIVISIONS, type Division } from '../../../shared/scoring/types'
import type { RegattaRotation, RegattaSummary } from '../../../shared/types/api'
import { validateRotation } from '../../../shared/validation/rotation'
import type { RotationInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, query, queryOne, withTransaction } from '../../utils/db'
import { rejectIf } from '../../utils/http'
import { lockOpenRegatta } from './manageRegattas'

interface RotationShape {
  id: number
  divisionCount: number
  scoring: 'standard' | 'combined'
}

/** The regatta's rotation, with entries in alphabetical order (the default sail order). */
export async function loadRotation(regatta: RotationShape, entryIds: number[]): Promise<Rotation> {
  const [row, sails] = await Promise.all([
    queryOne<{ style: StoredRotation['style']; races_per_set: number }>(
      'SELECT style, races_per_set FROM rotations WHERE regatta_id = ?',
      [regatta.id],
    ),
    query<{ entry_id: number; division: Division; sail: string }>(
      'SELECT entry_id, division, sail FROM rotation_sails WHERE regatta_id = ?',
      [regatta.id],
    ),
  ])
  const stored = row
    ? {
        style: row.style,
        racesPerSet: row.races_per_set,
        sails: sails.map((s) => ({ entryId: s.entry_id, division: s.division, sail: s.sail })),
      }
    : null
  return effectiveRotation(stored, entryIds, regatta.divisionCount, regatta.scoring === 'combined')
}

/** The public Rotation page: every team's sail in every race. */
export async function regattaRotation(regatta: RegattaSummary): Promise<RegattaRotation> {
  const [entries, last] = await Promise.all([
    query<{ id: number; name: string; slug: string; school_name: string }>(
      `SELECT e.id, e.name, t.slug, t.school_name
         FROM entries e JOIN teams t ON t.id = e.team_id
        WHERE e.regatta_id = ? ORDER BY t.school_name, e.name`,
      [regatta.id],
    ),
    queryOne<{ n: number | null }>('SELECT MAX(number) AS n FROM races WHERE regatta_id = ?', [regatta.id]),
  ])
  return {
    regatta,
    entries: entries.map((e) => ({ id: e.id, name: e.name, team: { slug: e.slug, schoolName: e.school_name } })),
    rotation: await loadRotation(regatta, entries.map((e) => e.id)),
    lastRace: last?.n ?? 0,
  }
}

/** Replace the regatta's rotation. Scores don't change: finishes are stored by team, not sail. */
export function saveRotation(regattaId: number, input: RotationInput, userId: string) {
  return withTransaction(async (conn) => {
    const row = await lockOpenRegatta(conn, regattaId)
    const entries = await connQuery<{ id: number }>(conn, 'SELECT id FROM entries WHERE regatta_id = ?', [regattaId])
    rejectIf(
      validateRotation(input, {
        entryIds: entries.map((e) => e.id),
        divisions: DIVISIONS.slice(0, row.division_count),
        combined: row.scoring === 'combined',
      }),
    )
    await connExec(
      conn,
      `INSERT INTO rotations (regatta_id, style, races_per_set, updated_by) VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE style = VALUES(style), races_per_set = VALUES(races_per_set), updated_by = VALUES(updated_by)`,
      [regattaId, input.style, input.racesPerSet, userId],
    )
    await connExec(conn, 'DELETE FROM rotation_sails WHERE regatta_id = ?', [regattaId])
    if (input.sails.length) {
      await connExec(conn, 'INSERT INTO rotation_sails (entry_id, division, regatta_id, sail) VALUES ?', [
        input.sails.map((s) => [s.entryId, s.division, regattaId, s.sail]),
      ])
    }
  })
}
