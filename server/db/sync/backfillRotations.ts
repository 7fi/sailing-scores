/**
 * Fetch rotations for regattas already stored, such as the imported seasons, which the regular
 * sync has no reason to look at again (npm run db:sync -- --rotations). Finished regattas that have
 * one are skipped, so a run that stopped halfway can be repeated. Team racing's come with its races.
 */
import type mysql from 'mysql2/promise'
import { batch } from '../statements'
import { parseRotationsPage } from './rotationsPage'
import { PARALLEL, getPage } from './techscore'
import { writeRotation } from './writeRotation'

export async function backfillRotations(
  conn: mysql.Connection,
  { seasons, dryRun, log }: { seasons: string[]; dryRun: boolean; log: (line: string) => void },
): Promise<number> {
  // Regattas from an import made before regattas had a source_key are at the same season and slug.
  const [regattas] = await conn.query<mysql.RowDataPacket[]>(
    `SELECT r.id, COALESCE(r.source_key, CONCAT(s.slug, '/', r.slug)) AS source_key
       FROM regattas r JOIN seasons s ON s.id = r.season_id
      WHERE (r.source_key IS NOT NULL OR r.created_by IS NULL)
        AND r.scoring <> 'team'
        AND EXISTS (SELECT 1 FROM entries e WHERE e.regatta_id = r.id)
        AND (r.status <> 'final' OR NOT EXISTS (SELECT 1 FROM posted_rotations p WHERE p.regatta_id = r.id))
        ${seasons.length ? 'AND s.slug IN (?)' : ''}
      ORDER BY r.start_date DESC, r.id DESC`,
    seasons.length ? [seasons] : [],
  )
  log(`${regattas.length} regattas to check`)
  const n = { stored: 0, none: 0, failed: 0, unmatched: 0 }
  for (let i = 0; i < regattas.length; i += PARALLEL) {
    const group = regattas.slice(i, i + PARALLEL)
    const pages = await Promise.allSettled(group.map((r) => getPage(`${r.source_key}/rotations/`)))
    for (const [k, r] of group.entries()) {
      try {
        const got = pages[k]!
        if (got.status === 'rejected') throw got.reason
        const rotation = got.value.status === 'changed' ? parseRotationsPage(got.value.html) : null
        if (!rotation) n.none++
        if (rotation && dryRun) n.stored++
        if (dryRun) continue
        const db = batch(conn)
        db.later(['START TRANSACTION'])
        const { boats, unmatched } = await writeRotation(db, r.id, rotation)
        await db.run([['COMMIT']])
        if (rotation && boats) n.stored++
        if (unmatched) {
          n.unmatched++
          log(`${r.source_key}: ${unmatched} of ${rotation!.rows.length} rotation rows match no team`)
        }
      } catch (err) {
        await conn.rollback().catch(() => {})
        n.failed++
        console.error(`${r.source_key}: failed: ${err instanceof Error ? err.message.slice(0, 300) : err}`)
      }
    }
    const done = Math.min(i + PARALLEL, regattas.length)
    if (done === regattas.length || Math.floor(done / 200) > Math.floor(i / 200)) log(`${done}/${regattas.length}`)
  }
  log(
    `${dryRun ? '[dry run] ' : ''}Rotations: ${n.stored} stored, ${n.none} regattas have none` +
      `${n.unmatched ? `, ${n.unmatched} with rows that match no team` : ''}${n.failed ? `, ${n.failed} failed` : ''}`,
  )
  return n.failed
}
