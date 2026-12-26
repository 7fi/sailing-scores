/** Store the rotation techscore posts for a regatta (posted_rotations, posted_sails). */
import type { Batch } from '../statements'
import { nameRows, type RotationsPage } from './rotationsPage'

/** A boat in a regatta, with its team's techscore link. */
export interface RotationEntry {
  id: number
  name: string
  link: string
}

/**
 * Entry ids for the page's rows: by team and boat name, as the scores name them. A team with one
 * boat matches whatever the name, since hosts sometimes rename one after posting the rotation.
 */
export function matchRows(page: RotationsPage, entries: RotationEntry[]) {
  const byName = new Map(entries.map((e) => [`${e.link}|${e.name.toLowerCase()}`, e.id]))
  const byTeam = new Map<string, number[]>()
  for (const e of entries) byTeam.set(e.link, [...(byTeam.get(e.link) ?? []), e.id])
  const named = nameRows(page)
  const boats = new Map<string, Set<string>>()
  for (const r of named) boats.set(r.teamLink, (boats.get(r.teamLink) ?? new Set()).add(r.name.toLowerCase()))
  const matched: { entryId: number; row: (typeof named)[number] }[] = []
  let unmatched = 0
  for (const row of named) {
    const only = byTeam.get(row.teamLink)
    const entryId =
      byName.get(`${row.teamLink}|${row.name.toLowerCase()}`) ??
      (only?.length === 1 && boats.get(row.teamLink)!.size === 1 ? only[0] : undefined)
    if (entryId) matched.push({ entryId, row })
    else unmatched++
  }
  return { matched, unmatched }
}

/**
 * Replace a regatta's posted rotation, or remove it if `page` is null. Call inside a transaction,
 * once the regatta's `entries` are stored; they're read if not given. Leaves its last writes waiting in
 * `db`. Returns how many boats were stored and how many rows had no entry.
 */
export async function writeRotation({ run, later }: Batch, regattaId: number, page: RotationsPage | null, entries?: RotationEntry[]) {
  later(['DELETE FROM posted_rotations WHERE regatta_id = ?', [regattaId]])
  if (!page) return { boats: 0, unmatched: 0 }
  const [found] = entries
    ? [entries]
    : ((await run([
        ['SELECT e.id, e.name, COALESCE(t.source_key, t.slug) AS link FROM entries e JOIN teams t ON t.id = e.team_id WHERE e.regatta_id = ?', [regattaId]],
      ])) as [RotationEntry[]])
  const { matched, unmatched } = matchRows(page, found)
  if (!matched.length) return { boats: 0, unmatched }
  later(
    ['INSERT INTO posted_rotations (regatta_id, description) VALUES (?, ?)', [regattaId, page.description]],
    [
      'INSERT INTO posted_sails (entry_id, division, regatta_id, sails, colors) VALUES ?',
      [matched.map(({ entryId, row }) => [entryId, row.division, regattaId, JSON.stringify(row.sails), row.colors && JSON.stringify(row.colors)])],
    ],
  )
  return { boats: matched.length, unmatched }
}
