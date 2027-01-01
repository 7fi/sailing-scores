/**
 * Made-up rotations for the made-up regattas of npm run db:seed. Real regattas get techscore's
 * (server/db/sync/rotationsPage.ts), or none. Seeded by regatta id, so re-running gives the same ones.
 */
import type mysql from 'mysql2/promise'
import { DIVISIONS, type Division } from '../../shared/scoring/types'
import type { RotationStyle } from '../../shared/scoring/rotation'

/** Small seeded random numbers (mulberry32), so a regatta always gets the same rotation. */
function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const pick = <T>(rand: () => number, weighted: [T, number][]): T => {
  let r = rand() * weighted.reduce((s, [, w]) => s + w, 0)
  for (const [v, w] of weighted) if ((r -= w) < 0) return v
  return weighted[0]![0]
}

interface RegattaRow {
  id: number
  division_count: number
  scoring: 'standard' | 'combined'
}

/** One regatta's made-up rotation: style, races per set and each entry's first sail per division. */
export function fakeRotation(regatta: RegattaRow, entryIds: number[]) {
  const rand = random(regatta.id * 7919)
  const even = entryIds.length % 2 === 0
  let style = pick<RotationStyle>(rand, [
    ['standard', 65],
    ['swap', 25],
    ['none', 10],
  ])
  if (style === 'swap' && !even) style = 'standard'
  const racesPerSet = style === 'none' ? 2 : pick(rand, style === 'swap' ? [[1, 1], [2, 1]] : [[2, 6], [1, 2], [3, 2]])

  const order = [...entryIds]
  if (rand() < 0.5) {
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      ;[order[i], order[j]] = [order[j]!, order[i]!]
    }
  }
  // Most fleets are numbered from 1; some hosts' boats start higher.
  const first = pick(rand, [[1, 7], [11, 1], [21, 1], [101, 1]])
  const sails: [number, Division, string][] = []
  for (const [k, division] of DIVISIONS.slice(0, regatta.division_count).entries()) {
    const offset = regatta.scoring === 'combined' ? k * order.length : 0
    order.forEach((entryId, i) => sails.push([entryId, division, String(first + offset + i)]))
  }
  return { style, racesPerSet, sails }
}

/** Give every regatta with teams but no rotation a made-up one. Returns how many were added. */
export async function fillRotations(conn: mysql.Connection, log = (_: string) => {}) {
  const [regattas] = await conn.query<(RegattaRow & mysql.RowDataPacket)[]>(
    `SELECT r.id, r.division_count, r.scoring FROM regattas r
      WHERE NOT EXISTS (SELECT 1 FROM rotations o WHERE o.regatta_id = r.id)
        AND EXISTS (SELECT 1 FROM entries e WHERE e.regatta_id = r.id)
      ORDER BY r.id`,
  )
  for (let i = 0; i < regattas.length; i += 200) {
    const batch = regattas.slice(i, i + 200)
    const [entries] = await conn.query<({ id: number; regatta_id: number } & mysql.RowDataPacket)[]>(
      `SELECT e.id, e.regatta_id FROM entries e JOIN teams t ON t.id = e.team_id
        WHERE e.regatta_id IN (?) ORDER BY t.school_name, e.name`,
      [batch.map((r) => r.id)],
    )
    const byRegatta = new Map<number, number[]>()
    for (const e of entries) byRegatta.set(e.regatta_id, [...(byRegatta.get(e.regatta_id) ?? []), e.id])
    const rotations: unknown[][] = []
    const sails: unknown[][] = []
    for (const r of batch) {
      const made = fakeRotation(r, byRegatta.get(r.id) ?? [])
      rotations.push([r.id, made.style, made.racesPerSet, true])
      for (const [entryId, division, sail] of made.sails) sails.push([entryId, division, r.id, sail])
    }
    await conn.beginTransaction()
    await conn.query('INSERT INTO rotations (regatta_id, style, races_per_set, made_up) VALUES ?', [rotations])
    if (sails.length) await conn.query('INSERT INTO rotation_sails (entry_id, division, regatta_id, sail) VALUES ?', [sails])
    await conn.commit()
    log(`Rotations ${Math.min(i + 200, regattas.length)}/${regattas.length}`)
  }
  return regattas.length
}
