import type mysql from 'mysql2/promise'
import { MergeError, mergeSailors } from './mergeSailors'

export interface KeyedMerge {
  /** Each sailor by techscore key (sailors.source_key) or by slug. */
  from: string
  into: string
  by?: string | null
}

/** Merge pairs named by key, each in its own transaction, saying what happened to each. */
export async function mergeByKey(conn: mysql.Connection, pairs: KeyedMerge[], { dryRun = false, log = (_: string) => {} } = {}) {
  /** The sailor now, following a merge that's already been made. */
  const find = async (key: string) => {
    const [[sailor]] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT id FROM (
         SELECT id, source_key = ? AS exact FROM sailors WHERE source_key = ? OR slug = ?
         UNION ALL SELECT into_id, source_key = ? FROM sailor_merges WHERE source_key = ? OR slug = ?
       ) found ORDER BY exact DESC LIMIT 1`,
      [key, key, key, key, key, key],
    )
    return sailor?.id as number | undefined
  }
  const counts = { merged: 0, already: 0, missing: 0, refused: 0 }
  for (const { from, into, by } of pairs) {
    const [merge, keep] = [await find(from), await find(into)]
    if (!merge || !keep) {
      counts.missing++
      log(`${from} -> ${into}: skipped, no ${[!merge && from, !keep && into].filter(Boolean).join(' or ')} here`)
      continue
    }
    if (merge === keep) {
      counts.already++
      log(`${from} -> ${into}: already merged`)
      continue
    }
    await conn.beginTransaction()
    try {
      await mergeSailors(conn, { keep, merge, by: by ?? null })
      await (dryRun ? conn.rollback() : conn.commit())
      counts.merged++
      log(`${from} -> ${into}: ${dryRun ? 'would merge' : 'merged'}`)
    } catch (err) {
      await conn.rollback()
      if (!(err instanceof MergeError)) throw err
      counts.refused++
      log(`${from} -> ${into}: refused. ${err.message}`)
    }
  }
  return counts
}
