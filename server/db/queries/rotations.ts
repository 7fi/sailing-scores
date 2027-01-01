/** Sail rotations: read (public and manage pages) and save (scorers). See shared/scoring/rotation.ts. */
import { effectiveRotation, postedRotation, type PostedBoat, type Rotation, type SailColors, type StoredRotation, type TwoFleets } from '../../../shared/scoring/rotation'
import { DIVISIONS, type Division, type ScoringFormat } from '../../../shared/scoring/types'
import type { EntrySailor, MyBoat, RegattaRotation, RegattaSummary } from '../../../shared/types/api'
import { validateRotation } from '../../../shared/validation/rotation'
import type { RotationInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, query, queryOne, withTransaction } from '../../utils/db'
import { rejectIf } from '../../utils/http'
import { lockFleetRegatta } from './manageRegattas'
import { teamRotation } from './teamRacing'
import { entrySailorJson, parseEntrySailor } from './teamRef'

interface RotationShape {
  id: number
  divisionCount: number
  scoring: ScoringFormat
}

/**
 * The regatta's rotation, with entries in alphabetical order (the default sail order): the one
 * saved on this site, or else the one posted on techscore.
 */
export async function loadRotation(regatta: RotationShape, entryIds: number[]): Promise<Rotation> {
  const [row, sails, posted, boats] = await Promise.all([
    queryOne<{ style: StoredRotation['style']; races_per_set: number; two_fleets: TwoFleets | null; sail_colors: SailColors[] | null; made_up: 0 | 1 }>(
      'SELECT style, races_per_set, two_fleets, sail_colors, made_up FROM rotations WHERE regatta_id = ?',
      [regatta.id],
    ),
    query<{ entry_id: number; division: Division; sail: string }>(
      'SELECT entry_id, division, sail FROM rotation_sails WHERE regatta_id = ?',
      [regatta.id],
    ),
    queryOne<{ description: string | null }>('SELECT description FROM posted_rotations WHERE regatta_id = ?', [regatta.id]),
    query<{ entry_id: number; division: Division; sails: PostedBoat['sails']; colors: PostedBoat['colors'] }>(
      'SELECT entry_id, division, sails, colors FROM posted_sails WHERE regatta_id = ? ORDER BY division, entry_id',
      [regatta.id],
    ),
  ])
  const combined = regatta.scoring === 'combined'
  // A real rotation wins over made-up seed data, and one saved here over that.
  if (posted && (!row || row.made_up)) {
    return postedRotation(
      {
        description: posted.description,
        boats: boats.map((b) => ({ entryId: b.entry_id, division: b.division, sails: b.sails, colors: b.colors })),
      },
      entryIds,
      regatta.divisionCount,
      combined,
    )
  }
  const stored = row
    ? {
        style: row.style,
        racesPerSet: row.races_per_set,
        twoFleets: row.two_fleets,
        colors: row.sail_colors,
        sails: sails.map((s) => ({ entryId: s.entry_id, division: s.division, sail: s.sail })),
      }
    : null
  return effectiveRotation(stored, entryIds, regatta.divisionCount, combined)
}

/** The public Rotation page: every team's sail in every race. */
export async function regattaRotation(regatta: RegattaSummary): Promise<RegattaRotation> {
  const [entries, last] = await Promise.all([
    query<{ id: number; name: string; slug: string; school_name: string; sailor: EntrySailor | string | null }>(
      `SELECT e.id, e.name, t.slug, t.school_name, ${entrySailorJson('s')} AS sailor
         FROM entries e JOIN teams t ON t.id = e.team_id LEFT JOIN sailors s ON s.id = e.sailor_id
        WHERE e.regatta_id = ? ORDER BY t.school_name, e.name`,
      [regatta.id],
    ),
    query<{ division: Division; n: number }>('SELECT division, MAX(number) AS n FROM races WHERE regatta_id = ? GROUP BY division', [regatta.id]),
  ])
  const { scoring } = regatta
  return {
    regatta,
    entries: entries.map((e) => ({
      id: e.id,
      name: e.name,
      team: { slug: e.slug, schoolName: e.school_name },
      ...(regatta.singlehanded ? { sailor: parseEntrySailor(e.sailor) } : {}),
    })),
    rotation: scoring === 'team' ? null : await loadRotation({ ...regatta, scoring }, entries.map((e) => e.id)),
    teamRacing: scoring === 'team' ? await teamRotation(regatta.id) : null,
    lastRaces: Object.fromEntries(last.map((l) => [l.division, l.n])),
  }
}

/**
 * The boats that are a sailor's at a regatta: the ones they're down to sail here, or else every
 * boat their team has entered (`confirmed` is false), since crews usually go in after racing.
 */
export async function sailorBoats(regattaId: number, startDate: string, userId: string): Promise<MyBoat[]> {
  const sailor = await queryOne<{ id: number }>('SELECT id FROM sailors WHERE user_id = ?', [userId])
  if (!sailor) return []
  const sailed = await query<{ entry_id: number; division: Division }>(
    // The division they last sailed in: a sailor who changes divisions is in the newer one.
    `SELECT rp.entry_id, r.division FROM rp_entries rp JOIN races r ON r.id = rp.race_id
      WHERE r.regatta_id = ? AND rp.sailor_id = ? ORDER BY r.number DESC, r.division LIMIT 1`,
    [regattaId, sailor.id],
  )
  if (sailed.length) return sailed.map((b) => ({ entryId: b.entry_id, division: b.division, confirmed: true }))
  // At a singlehanded regatta it's known before racing who each boat is.
  const own = await query<{ id: number }>('SELECT id FROM entries WHERE regatta_id = ? AND sailor_id = ?', [regattaId, sailor.id])
  if (own.length) return own.map((e) => ({ entryId: e.id, division: null, confirmed: true }))
  const entries = await query<{ id: number }>(
    `SELECT e.id FROM entries e JOIN teams t ON t.id = e.team_id JOIN sailors s ON s.team_id = t.id
      WHERE e.regatta_id = ? AND s.id = ? AND e.sailor_id IS NULL AND (s.grad_year IS NULL OR s.grad_year >= YEAR(?))
      ORDER BY e.name`,
    [regattaId, sailor.id, startDate],
  )
  return entries.map((e) => ({ entryId: e.id, division: null, confirmed: false }))
}

/** Replace the regatta's rotation. Scores don't change: finishes are stored by team, not sail. */
export function saveRotation(regattaId: number, input: RotationInput, userId: string) {
  return withTransaction(async (conn) => {
    // The sync leaves a rotation saved here alone, so one can be saved for a techscore regatta too.
    const row = await lockFleetRegatta(conn, regattaId, { allowTechscore: true })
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
      `INSERT INTO rotations (regatta_id, style, races_per_set, two_fleets, sail_colors, updated_by) VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE style = VALUES(style), races_per_set = VALUES(races_per_set), two_fleets = VALUES(two_fleets), sail_colors = VALUES(sail_colors), updated_by = VALUES(updated_by),
                               made_up = FALSE`,
      [regattaId, input.style, input.racesPerSet, input.twoFleets ? JSON.stringify(input.twoFleets) : null, input.colors ? JSON.stringify(input.colors) : null, userId],
    )
    await connExec(conn, 'DELETE FROM rotation_sails WHERE regatta_id = ?', [regattaId])
    if (input.sails.length) {
      await connExec(conn, 'INSERT INTO rotation_sails (entry_id, division, regatta_id, sail) VALUES ?', [
        input.sails.map((s) => [s.entryId, s.division, regattaId, s.sail]),
      ])
    }
  })
}
