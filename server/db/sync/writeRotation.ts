/** Store the rotation techscore posts for a regatta (posted_rotations, posted_sails). */
import type { Batch } from '../statements'
import { nameRows, type RotationsPage } from './rotationsPage'

/** A boat in a regatta, with its team's techscore link. */
export interface RotationEntry {
  id: number
  name: string
  link: string
  /** Whose boat it is, in a singlehanded regatta: techscore's key for them. */
  sailorKey?: string | null
}

/**
 * Entry ids for the page's rows: by sailor in singlehanded regattas, else by team and boat name, as the
 * scores name them. A team with one boat matches whatever the name, since hosts sometimes rename one
 * after posting the rotation.
 */
export function matchRows(page: RotationsPage, entries: RotationEntry[]) {
  const byName = new Map(entries.map((e) => [`${e.link}|${e.name.toLowerCase()}`, e.id]))
  const bySailor = Map.groupBy(entries.filter((e) => e.sailorKey), (e) => `${e.link}|${e.sailorKey}`)
  const byTeam = new Map<string, number[]>()
  for (const e of entries) byTeam.set(e.link, [...(byTeam.get(e.link) ?? []), e.id])
  const named = nameRows(page)
  const boats = new Map<string, Set<string>>()
  for (const r of named) boats.set(r.teamLink, (boats.get(r.teamLink) ?? new Set()).add(r.name.toLowerCase()))
  const matched: { entryId: number; row: (typeof named)[number] }[] = []
  let unmatched = 0
  // A boat has one row in each division. Someone entered in two singlehanded boats has a row for each.
  const taken = new Set<string>()
  const free = (id: number | undefined, row: (typeof named)[number]) => (id && !taken.has(`${id}${row.division}`) ? id : undefined)
  for (const row of named) {
    const only = byTeam.get(row.teamLink)
    const entryId =
      (row.sailor && bySailor.get(`${row.teamLink}|${row.sailor.key}`)?.find((e) => free(e.id, row))?.id) ??
      free(byName.get(`${row.teamLink}|${row.name.toLowerCase()}`), row) ??
      (only?.length === 1 && boats.get(row.teamLink)!.size === 1 ? free(only[0], row) : undefined)
    if (entryId) {
      matched.push({ entryId, row })
      taken.add(`${entryId}${row.division}`)
    } else unmatched++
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
        [
          `SELECT e.id, e.name, COALESCE(t.source_key, t.slug) AS link, s.source_key AS sailorKey
             FROM entries e JOIN teams t ON t.id = e.team_id LEFT JOIN sailors s ON s.id = e.sailor_id WHERE e.regatta_id = ?`,
          [regattaId],
        ],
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
