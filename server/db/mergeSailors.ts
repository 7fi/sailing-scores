/**
 * Merge two sailor records that are one person, and undo it. Runs inside the caller's transaction.
 *
 * Everything that points at the merged record moves to the one that's kept, then the record moves from
 * `sailors` to `sailor_merges`, with what's needed to put it back. Races remember which record they
 * were recorded under (rp_entries.recorded_as), including ones the sync adds later, so an undo gives
 * each record its own races.
 */
import type mysql from 'mysql2/promise'

type Conn = mysql.Connection
type Row = mysql.RowDataPacket

/** Why a merge or an undo can't happen, as a sentence for the person asking. */
export class MergeError extends Error {}

/**
 * Tables with a sailor_id that hold at most one row per sailor and `key`. When both records have the
 * row, the merged one's goes. `rest` is what else is needed to put it back.
 */
const LISTS: Record<string, { key: string[]; rest?: string[] }> = {
  roster_entries: { key: ['team_id', 'season_id'] },
  follows: { key: ['follower_id'] },
  hub_removed_sailors: { key: ['team_id'] },
  hub_event_roster: { key: ['event_id'] },
  hub_channel_members: { key: ['channel_id'] },
  hub_pairs: { key: ['event_id'], rest: ['pair', 'seat'] },
  hub_attendance: { key: ['event_id'], rest: ['mark'] },
  // A sailor can own several, so each car is its own key.
  hub_cars: { key: ['id'] },
  hub_car_people: { key: ['event_id', 'trip'], rest: ['car_id', 'driver'] },
  hub_lineup_seats: { key: ['event_id', 'published'], rest: ['team', 'division', 'role', 'seat'] },
  hub_availability: { key: ['team_id', 'weekend'], rest: ['free', 'reason'] },
  championship_corrections: { key: ['year', 'championship', 'team_id'], rest: ['is_in', 'note', 'created_by'] },
}
type ListRow = Record<string, string | number | null> & { both: 0 | 1 }

interface Details {
  first_name: string
  last_name: string
  grad_year: number | null
  gender: string | null
}

interface Moved {
  /** The record it was merged into then: that one may have been merged since. */
  into: number
  /** Rows of each list by their columns; `both` when the kept record had that row too. */
  lists: Record<string, ListRow[]>
  claims: number[]
  /** Coaches' notes. Missing from merges made before there were any. */
  notes?: number[]
  /** The account that came with the merged record. */
  account: string | null
  /** Records merged into this one before. */
  merges: number[]
  /** The kept record's details before and after. */
  before: Details
  after: Details
}

interface SailorRow extends Details {
  id: number
  slug: string
  source_key: string | null
  team_id: number | null
  user_id: string | null
  last_raced: string | null
}

async function rows<T>(conn: Conn, sql: string, params: unknown[] = []): Promise<T[]> {
  const [result] = await conn.query<Row[]>(sql, params)
  return result as T[]
}

/**
 * The merged sailor's name, class year and gender. If one of the records is linked to an account, its
 * owner keeps those up to date, so they win. Otherwise the kept record's name stays, and the class year
 * is the one on the record raced under last, since an extra year at college changes it.
 */
export function mergedDetails<T extends Details & { user_id: string | null; last_raced: string | null }>(keep: T, merge: T): Details {
  const owned = keep.user_id ? keep : merge.user_id ? merge : null
  const name = owned ?? keep
  const latest = owned ?? ((merge.last_raced ?? '') > (keep.last_raced ?? '') ? merge : keep)
  return {
    first_name: name.first_name,
    last_name: name.last_name,
    grad_year: latest.grad_year ?? keep.grad_year ?? merge.grad_year,
    gender: keep.gender ?? merge.gender,
  }
}

/** A race both sailors were in. Takes [sailorId, sailorId]. */
export const SHARED_RACE_SQL = `SELECT r.name AS regatta, x.division, x.number
    FROM rp_entries a JOIN rp_entries b ON b.race_id = a.race_id AND b.sailor_id = ?
    JOIN races x ON x.id = a.race_id JOIN regattas r ON r.id = x.regatta_id
   WHERE a.sailor_id = ? LIMIT 1`
export interface SharedRace {
  regatta: string
  division: string
  number: number
}
export const sharedRaceMessage = (r: SharedRace) => `Both sailed race ${r.division}${r.number} of ${r.regatta}, so they're two people.`

/** Put sailors on the team of their latest roster, or of two in that season, the one they raced for last. */
export async function updateTeams(conn: Conn, ids: number[]) {
  await conn.query(
    `UPDATE sailors s SET s.team_id = COALESCE((
       SELECT re.team_id FROM roster_entries re JOIN seasons se ON se.id = re.season_id
        WHERE re.sailor_id = s.id
        ORDER BY se.start_date DESC,
                 (SELECT MAX(r.start_date) FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
                   WHERE rp.sailor_id = s.id AND e.team_id = re.team_id AND r.season_id = re.season_id) DESC
        LIMIT 1), s.team_id)
      WHERE s.id IN (?)`,
    [ids],
  )
}

/** Merge one sailor into another. Throws a MergeError if they can't be the same person. */
export async function mergeSailors(conn: Conn, { keep: keepId, merge: mergeId, by }: { keep: number; merge: number; by: string | null }) {
  if (keepId === mergeId) throw new MergeError('Choose two different sailors.')
  const found = await rows<SailorRow>(
    conn,
    `SELECT s.id, s.slug, s.source_key, s.first_name, s.last_name, s.grad_year, s.gender, s.team_id, s.user_id,
            (SELECT MAX(r.start_date) FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id
              WHERE rp.sailor_id = s.id) AS last_raced
       FROM sailors s WHERE s.id IN (?) ORDER BY s.id FOR UPDATE`,
    [[keepId, mergeId]],
  )
  const keep = found.find((s) => s.id === keepId)
  const merge = found.find((s) => s.id === mergeId)
  if (!keep || !merge) throw new MergeError('One of these sailors is gone, perhaps already merged. Reload the page.')
  if (keep.user_id && merge.user_id) throw new MergeError('Both are linked to accounts, and a sailor can only have one.')
  const [race] = await rows<SharedRace>(conn, SHARED_RACE_SQL, [keepId, mergeId])
  if (race) throw new MergeError(sharedRaceMessage(race))

  // ---------------------------------------------------------- what they have
  await conn.query(
    'UPDATE rp_entries SET recorded_as = COALESCE(recorded_as, sailor_id), sailor_id = ? WHERE sailor_id = ?',
    [keepId, mergeId],
  )
  await conn.query('UPDATE entries SET sailor_id = ? WHERE sailor_id = ?', [keepId, mergeId])
  const lists: Moved['lists'] = {}
  for (const [table, { key, rest = [] }] of Object.entries(LISTS)) {
    const same = key.map((c) => `k.${c} = t.${c}`).join(' AND ')
    const list = await rows<ListRow>(
      conn,
      `SELECT ${[...key, ...rest].map((c) => `t.${c}`).join(', ')}, EXISTS(SELECT 1 FROM ${table} k WHERE k.sailor_id = ? AND ${same}) AS \`both\`
         FROM ${table} t WHERE t.sailor_id = ?`,
      [keepId, mergeId],
    )
    if (!list.length) continue
    lists[table] = list
    // Rows both have are skipped here, and go with the merged record below.
    await conn.query(`UPDATE IGNORE ${table} SET sailor_id = ? WHERE sailor_id = ?`, [keepId, mergeId])
  }
  const claims = (await rows<{ id: number }>(conn, 'SELECT id FROM sailor_claims WHERE sailor_id = ?', [mergeId])).map((c) => c.id)
  if (claims.length) await conn.query('UPDATE sailor_claims SET sailor_id = ? WHERE id IN (?)', [keepId, claims])
  const notes = (await rows<{ id: number }>(conn, 'SELECT id FROM coach_notes WHERE sailor_id = ?', [mergeId])).map((n) => n.id)
  if (notes.length) await conn.query('UPDATE coach_notes SET sailor_id = ?, updated_at = updated_at WHERE id IN (?)', [keepId, notes])
  const merges = (await rows<{ id: number }>(conn, 'SELECT sailor_id AS id FROM sailor_merges WHERE into_id = ?', [mergeId])).map((m) => m.id)
  if (merges.length) await conn.query('UPDATE sailor_merges SET into_id = ? WHERE sailor_id IN (?)', [keepId, merges])
  // Someone who isn't the merged sailor isn't this one either.
  await conn.query(
    `INSERT IGNORE INTO distinct_sailors (sailor_a, sailor_b, marked_by)
     SELECT LEAST(d.other, ?), GREATEST(d.other, ?), d.marked_by
       FROM (SELECT IF(sailor_a = ?, sailor_b, sailor_a) AS other, marked_by FROM distinct_sailors WHERE sailor_a = ? OR sailor_b = ?) d
      WHERE d.other <> ?`,
    [keepId, keepId, mergeId, mergeId, mergeId, keepId],
  )

  // ---------------------------------------------------------- the record itself
  const details = ({ first_name, last_name, grad_year, gender }: Details): Details => ({ first_name, last_name, grad_year, gender })
  const after = mergedDetails(keep, merge)
  const moved: Moved = { into: keepId, lists, claims, notes, account: merge.user_id, merges, before: details(keep), after }
  await conn.query('DELETE FROM sailors WHERE id = ?', [mergeId])
  await conn.query('INSERT INTO sailor_merges SET ?', [
    {
      sailor_id: mergeId, into_id: keepId, slug: merge.slug, source_key: merge.source_key, ...details(merge),
      team_id: merge.team_id, moved: JSON.stringify(moved), merged_by: by,
    },
  ])
  await conn.query('UPDATE sailors SET ?, user_id = ? WHERE id = ?', [after, keep.user_id ?? merge.user_id, keepId])
  await updateTeams(conn, [keepId])

  const account = keep.user_id ?? merge.user_id
  if (account) {
    // Nobody follows themselves, and a claimed sailor has no claims to review.
    await conn.query('DELETE FROM follows WHERE sailor_id = ? AND follower_id = ?', [keepId, account])
    await conn.query("UPDATE sailor_claims SET status = 'rejected', decided_by = ?, decided_at = NOW() WHERE sailor_id = ? AND status = 'pending'", [by, keepId])
  }
  return { keep: keep.slug, merged: merge.slug }
}

/** Split a merged record off again, with its own races, rosters, followers and account. */
export async function undoMerge(conn: Conn, mergedId: number) {
  const [m] = await rows<Details & { into_id: number; slug: string; source_key: string | null; team_id: number | null; moved: Moved | string; merged_at: Date }>(
    conn,
    `SELECT into_id, slug, source_key, first_name, last_name, grad_year, gender, team_id, moved, merged_at
       FROM sailor_merges WHERE sailor_id = ? FOR UPDATE`,
    [mergedId],
  )
  if (!m) throw new MergeError('This merge has already been undone. Reload the page.')
  const moved = (typeof m.moved === 'string' ? JSON.parse(m.moved) : m.moved) as Moved
  const keepId = m.into_id
  const [keep] = await rows<Details & { slug: string; user_id: string | null }>(
    conn,
    'SELECT slug, user_id, first_name, last_name, grad_year, gender FROM sailors WHERE id = ? FOR UPDATE',
    [keepId],
  )

  const accountBack = !!moved.account && keep!.user_id === moved.account
  if (accountBack) await conn.query('UPDATE sailors SET user_id = NULL WHERE id = ?', [keepId])
  await conn.query('INSERT INTO sailors SET ?', [
    {
      id: mergedId, slug: m.slug, source_key: m.source_key, first_name: m.first_name, last_name: m.last_name,
      grad_year: m.grad_year, gender: m.gender, team_id: m.team_id, user_id: accountBack ? moved.account : null,
    },
  ])
  await conn.query('DELETE FROM sailor_merges WHERE sailor_id = ?', [mergedId])
  // Give the kept record its own details back, except any changed since.
  if (moved.into === keepId) {
    const back = Object.fromEntries(
      (Object.keys(moved.before) as (keyof Details)[]).filter((k) => keep![k] === moved.after[k]).map((k) => [k, moved.before[k]]),
    )
    if (Object.keys(back).length) await conn.query('UPDATE sailors SET ? WHERE id = ?', [back, keepId])
  }

  // Records merged into this one before come along, if they're still where it was.
  const along = moved.merges.length
    ? (await rows<{ id: number }>(conn, 'SELECT sailor_id AS id FROM sailor_merges WHERE into_id = ? AND sailor_id IN (?)', [keepId, moved.merges])).map((x) => x.id)
    : []
  if (along.length) await conn.query('UPDATE sailor_merges SET into_id = ? WHERE sailor_id IN (?)', [mergedId, along])
  await conn.query('UPDATE rp_entries SET sailor_id = ?, recorded_as = NULLIF(recorded_as, ?) WHERE sailor_id = ? AND recorded_as IN (?)', [
    mergedId, mergedId, keepId, [mergedId, ...along],
  ])
  // Singlehanded boats go back to whoever sailed them.
  await conn.query(
    `UPDATE entries e SET e.sailor_id = ?
      WHERE e.sailor_id = ? AND EXISTS(SELECT 1 FROM rp_entries rp WHERE rp.entry_id = e.id AND rp.sailor_id = ?)`,
    [mergedId, keepId, mergedId],
  )

  for (const [table, list] of Object.entries(moved.lists)) {
    const { key, rest = [] } = LISTS[table]!
    const all = [...key, ...rest]
    for (const row of list) {
      // IGNORE also skips rows whose team, event or account has been deleted since, or whose seat was taken.
      if (row.both) await conn.query(`INSERT IGNORE INTO ${table} (${all.join(', ')}, sailor_id) VALUES (?)`, [[...all.map((c) => row[c]), mergedId]])
      else {
        await conn.query(`UPDATE IGNORE ${table} SET sailor_id = ? WHERE sailor_id = ? AND ${key.map((c) => `${c} = ?`).join(' AND ')}`, [
          mergedId, keepId, ...key.map((c) => row[c]),
        ])
      }
    }
  }
  if (moved.claims.length) await conn.query('UPDATE sailor_claims SET sailor_id = ? WHERE sailor_id = ? AND id IN (?)', [mergedId, keepId, moved.claims])
  // Notes written since the merge stay with the sailor kept.
  if (moved.notes?.length) await conn.query('UPDATE coach_notes SET sailor_id = ?, updated_at = updated_at WHERE sailor_id = ? AND id IN (?)', [mergedId, keepId, moved.notes])

  // Races synced since the merge: each record is on the rosters of the teams it raced for, and the kept
  // one leaves those it was only put on for the other's races.
  const RACED = `SELECT DISTINCT e.team_id, r.season_id, rp.sailor_id
       FROM rp_entries rp JOIN entries e ON e.id = rp.entry_id JOIN regattas r ON r.id = e.regatta_id`
  await conn.query(`INSERT IGNORE INTO roster_entries (team_id, season_id, sailor_id) ${RACED} WHERE rp.sailor_id IN (?)`, [[keepId, mergedId]])
  await conn.query(
    `DELETE re FROM roster_entries re
       JOIN (${RACED} WHERE rp.sailor_id = ?) theirs ON theirs.team_id = re.team_id AND theirs.season_id = re.season_id
       LEFT JOIN (${RACED} WHERE rp.sailor_id = ?) own ON own.team_id = re.team_id AND own.season_id = re.season_id
      WHERE re.sailor_id = ? AND re.created_at >= ? AND own.team_id IS NULL`,
    [mergedId, keepId, keepId, m.merged_at],
  )
  await updateTeams(conn, [keepId, mergedId])
  return { keep: keep!.slug, restored: m.slug }
}
