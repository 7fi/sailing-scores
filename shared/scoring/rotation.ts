/**
 * Sail rotations: which boat each team sails in each race. Teams start in the sails the scorer
 * gives them and move through the regatta's sails every few races, so no team keeps a fast boat.
 *
 * - standard: every team moves up one sail (the last wraps to the first).
 * - swap: teams that started in even sails move up one, odd sails down one, so pairs trade boats.
 *   Needs an even number of teams.
 * - none: every team keeps its first boat.
 *
 * "Up one sail" means the next sail in the division's sorted list, so sails needn't be 1 to n.
 */
import { DIVISIONS, type Division } from './types'

export const ROTATION_STYLES = ['standard', 'swap', 'none'] as const
export type RotationStyle = (typeof ROTATION_STYLES)[number]

export const DEFAULT_ROTATION = { style: 'standard', racesPerSet: 2 } as const satisfies {
  style: RotationStyle
  racesPerSet: number
}

export interface SailAssignment {
  entryId: number
  sail: string
}

export interface Rotation {
  style: RotationStyle
  /** Races sailed before teams move to the next boat. */
  racesPerSet: number
  /** Each division's first-race sails, in sail order. */
  divisions: { division: Division; sails: SailAssignment[] }[]
  /** False until a scorer saves one: then it's alphabetical order, standard, every two races. */
  custom: boolean
}

/** Sails in natural order: 2 before 10, letters after numbers. */
export const compareSails = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })

/** Which set a race falls in: races 1–2 are set 0 with two races per set. */
export const setIndex = (race: number, racesPerSet: number) => Math.floor((race - 1) / Math.max(1, racesPerSet))

/** Direct swap only works with pairs of teams; with an odd number it falls back to standard. */
export const styleFor = (style: RotationStyle, teams: number): RotationStyle => (style === 'swap' && teams % 2 ? 'standard' : style)

/** Index in the sorted sails of the boat that started at `i` (0-based) after `shift` sets. */
export function rotatedIndex(style: RotationStyle, i: number, n: number, shift: number): number {
  if (style === 'none' || n === 0) return i
  // i is 0-based, so even i is an odd sail (1, 3, 5…), which moves down in a swap.
  const step = styleFor(style, n) === 'swap' && i % 2 === 0 ? -shift : shift
  return (((i + step) % n) + n) % n
}

/** Each entry's sail in one race of one division, from that division's first-race sails. */
export function sailsForRace(
  rotation: Pick<Rotation, 'style' | 'racesPerSet'>,
  start: SailAssignment[],
  race: number,
): Map<number, string> {
  const order = [...start].sort((a, b) => compareSails(a.sail, b.sail))
  const shift = setIndex(race, rotation.racesPerSet)
  return new Map(order.map((a, i) => [a.entryId, order[rotatedIndex(rotation.style, i, order.length, shift)]!.sail]))
}

/** Sails for one race: by division, then entry. */
export function raceSails(rotation: Rotation, race: number): Map<Division, Map<number, string>> {
  return new Map(rotation.divisions.map((d) => [d.division, sailsForRace(rotation, d.sails, race)]))
}

/** True when every division has the same sail for every team (the usual setup outside combined scoring). */
export function sameInEveryDivision(rotation: Rotation): boolean {
  const [first, ...rest] = rotation.divisions
  if (!first) return true
  const key = (s: SailAssignment[]) => s.map((a) => `${a.entryId}:${a.sail}`).sort().join(',')
  return rest.every((d) => key(d.sails) === key(first.sails))
}

/** The smallest whole-number sails not in `used`. */
function freeNumbers(used: Set<string>, count: number): string[] {
  const out: string[] = []
  for (let n = 1; out.length < count; n++) if (!used.has(String(n))) out.push(String(n))
  return out
}

export interface StoredRotation {
  style: RotationStyle
  racesPerSet: number
  sails: { entryId: number; division: Division; sail: string }[]
}

/**
 * The rotation to use: the saved one, with sails filled in for teams added since, or the default.
 * New sails are the lowest free numbers, in the order `entryIds` lists the teams (alphabetical).
 * Divisions share sails, except in combined scoring, where every boat is on the course at once and
 * each division gets its own (A 1–9, B 10–18).
 */
export function effectiveRotation(
  stored: StoredRotation | null,
  entryIds: number[],
  divisionCount: number,
  combined: boolean,
): Rotation {
  const divisions = DIVISIONS.slice(0, divisionCount)
  const entries = new Set(entryIds)
  const usedEverywhere = new Set<string>()
  const result: Rotation['divisions'] = []
  for (const [k, division] of divisions.entries()) {
    const saved = (stored?.sails ?? []).filter((s) => s.division === division && entries.has(s.entryId))
    let sails: SailAssignment[]
    if (!saved.length && k > 0 && !combined) {
      sails = result[0]!.sails.map((s) => ({ ...s }))
    } else {
      const has = new Set(saved.map((s) => s.entryId))
      const used = new Set(saved.map((s) => s.sail))
      if (combined) for (const s of usedEverywhere) used.add(s)
      const missing = entryIds.filter((id) => !has.has(id))
      const numbers = freeNumbers(used, missing.length)
      sails = [...saved.map((s) => ({ entryId: s.entryId, sail: s.sail })), ...missing.map((entryId, i) => ({ entryId, sail: numbers[i]! }))]
    }
    sails.sort((a, b) => compareSails(a.sail, b.sail))
    for (const s of sails) usedEverywhere.add(s.sail)
    result.push({ division, sails })
  }
  return {
    style: stored?.style ?? DEFAULT_ROTATION.style,
    racesPerSet: stored?.racesPerSet ?? DEFAULT_ROTATION.racesPerSet,
    divisions: result,
    custom: !!stored,
  }
}
