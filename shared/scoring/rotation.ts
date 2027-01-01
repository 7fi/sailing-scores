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
 *
 * Where the host has two fleets of boats (FJs and 420s), A division starts in one and B in the other, and they switch
 * every few races or at the end of a day (`twoFleets`). A team then goes on where it would have been in the
 * other fleet by now: the boat its other division would have moved to.
 *
 * That is how a rotation set on this site works. One posted on techscore is kept as its sail for
 * every race (`posted`) and never worked out, because the real ones don't all follow these rules.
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

/** Colors of sails, by sail: {"1": "#dc2626"}. Sails nobody gave a color aren't in it. */
export type SailColors = Record<string, string>

export interface TwoFleets {
  /** What A division starts in, and what B does: ["FJ", "420"]. */
  names: [string, string]
  /** Races between switches. Null when they switch after the races in `after` instead. */
  every: number | null
  /** The last race of each day but the last, known once it has been sailed. */
  after: number[]
}

export interface Rotation {
  style: RotationStyle
  /** Races sailed before teams move to the next boat. */
  racesPerSet: number
  /** Each division's first-race sails, in sail order. */
  divisions: { division: Division; sails: SailAssignment[] }[]
  /** Null when every division sails the same boats. Only with two divisions that race apart. */
  twoFleets?: TwoFleets | null
  /** What the scorer said the sails look like: one for all the boats or, with two fleets, one for each in the order of their names. */
  colors?: SailColors[] | null
  /** `default`: nobody has set one, so it's alphabetical order, standard, every two races. */
  source: 'default' | 'saved' | 'techscore'
  /** Techscore's rotation, race by race. When it's here, style, racesPerSet and first sails don't decide anything. */
  posted?: PostedRotation
}

export interface PostedRotation {
  /** Techscore's sentence on how teams move. */
  description: string | null
  boats: PostedBoat[]
}

/** One team's boats in one division, by race: the first is race 1's. */
export interface PostedBoat {
  entryId: number
  division: Division
  sails: (string | null)[]
  /** The sails' colors ("#080"), if the host set any. */
  colors: (string | null)[] | null
}

/** Sails in natural order: 2 before 10, letters after numbers. */
export const compareSails = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })

/** Which set a race falls in: races 1–2 are set 0 with two races per set. */
export const setIndex = (race: number, racesPerSet: number) => Math.floor((race - 1) / Math.max(1, racesPerSet))

/** Whether two divisions could each have a fleet of their own: in combined scoring they race each other, in one kind of boat. */
export const canHaveTwoFleets = (divisions: number, combined: boolean) => divisions === 2 && !combined

/** The races after which the divisions switch fleets, before `race`. */
export function switchesBefore(race: number, fleets: TwoFleets): number[] {
  const { every } = fleets
  if (every) return Array.from({ length: Math.floor((race - 1) / every) }, (_, i) => (i + 1) * every)
  return [...new Set(fleets.after)].filter((r) => r < race).sort((a, b) => a - b)
}

/** The fleet a division sails in a race: 0 is the one A starts in. */
export const fleetIn = (division: Division, race: number, fleets: TwoFleets): 0 | 1 =>
  ((DIVISIONS.indexOf(division) + switchesBefore(race, fleets).length) % 2) as 0 | 1

/** How many moves a team has made by a race. Switching fleets is a move too, so the count of races starts over after it. */
export function movesBefore(race: number, { racesPerSet, twoFleets }: Pick<Rotation, 'racesPerSet' | 'twoFleets'>): number {
  let moves = 0
  let start = 1
  for (const last of twoFleets ? switchesBefore(race, twoFleets) : []) {
    moves += setIndex(last - start + 1, racesPerSet) + 1
    start = last + 1
  }
  return moves + setIndex(race - start + 1, racesPerSet)
}

/** Direct swap only works with pairs of teams; with an odd number it falls back to standard. */
export const styleFor = (style: RotationStyle, teams: number): RotationStyle => (style === 'swap' && teams % 2 ? 'standard' : style)

/** Index in the sorted sails of the boat that started at `i` (0-based) after `shift` sets. */
export function rotatedIndex(style: RotationStyle, i: number, n: number, shift: number): number {
  if (style === 'none' || n === 0) return i
  // i is 0-based, so even i is an odd sail (1, 3, 5…), which moves down in a swap.
  const step = styleFor(style, n) === 'swap' && i % 2 === 0 ? -shift : shift
  return (((i + step) % n) + n) % n
}

/** Each entry's sail in one race, from the first-race sails of the boats that are sailed in it. */
export function sailsForRace(
  rotation: Pick<Rotation, 'style' | 'racesPerSet' | 'twoFleets'>,
  start: SailAssignment[],
  race: number,
): Map<number, string> {
  const order = [...start].sort((a, b) => compareSails(a.sail, b.sail))
  const shift = movesBefore(race, rotation)
  return new Map(order.map((a, i) => [a.entryId, order[rotatedIndex(rotation.style, i, order.length, shift)]!.sail]))
}

/** Sails for one race: by division, then entry. */
export function raceSails(rotation: Rotation, race: number): Map<Division, Map<number, string>> {
  if (rotation.posted) {
    const out = new Map<Division, Map<number, string>>(rotation.divisions.map((d) => [d.division, new Map()]))
    for (const b of rotation.posted.boats) {
      const sail = b.sails[race - 1]
      if (sail) out.get(b.division)?.set(b.entryId, sail)
    }
    return out
  }
  const { twoFleets } = rotation
  return new Map(
    rotation.divisions.map((d) => [d.division, sailsForRace(rotation, twoFleets ? rotation.divisions[fleetIn(d.division, race, twoFleets)]!.sails : d.sails, race)]),
  )
}

/** "FJ" or "420", where there are two fleets: a sail number may be in both. */
export const fleetName = (rotation: Pick<Rotation, 'twoFleets' | 'posted'>, division: Division, race: number): string | null =>
  rotation.twoFleets && !rotation.posted ? rotation.twoFleets.names[fleetIn(division, race, rotation.twoFleets)] : null

/** True when every division has the same sail for every team (the usual setup outside combined scoring). */
export function sameInEveryDivision(rotation: Rotation): boolean {
  const [first, ...rest] = rotation.divisions
  if (!first) return true
  if (rotation.twoFleets && !rotation.posted) return false
  if (rotation.posted) {
    const boats = rotation.posted.boats
    const sails = (d: Division) => boats.filter((b) => b.division === d).map((b) => `${b.entryId}:${b.sails.join('|')}`).sort().join(',')
    return rest.every((d) => sails(d.division) === sails(first.division))
  }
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
  twoFleets?: TwoFleets | null
  colors?: SailColors[] | null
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
    // The regatta may have been given other divisions since.
    twoFleets: canHaveTwoFleets(divisionCount, combined) ? (stored?.twoFleets ?? null) : null,
    colors: stored?.colors ?? null,
    divisions: result,
    source: stored ? 'saved' : 'default',
  }
}

/** Techscore's rotation, with each team's first sail as its starting one (what the rotation editor starts from). */
export function postedRotation(posted: PostedRotation, entryIds: number[], divisionCount: number, combined: boolean): Rotation {
  const first = posted.boats.flatMap((b) => {
    const sail = b.sails.find(Boolean)
    return sail ? [{ entryId: b.entryId, division: b.division, sail }] : []
  })
  const text = posted.description ?? ''
  const every = /every race\b/.test(text) ? 1 : Number(/every (\d+) races/.exec(text)?.[1]) || DEFAULT_ROTATION.racesPerSet
  const style = /^remain/i.test(text) ? 'none' : /\(swap\)/i.test(text) && entryIds.length % 2 === 0 ? 'swap' : 'standard'
  return {
    ...effectiveRotation({ style, racesPerSet: every, sails: first }, entryIds, divisionCount, combined),
    source: 'techscore',
    posted,
  }
}

/** How many races a posted rotation covers. */
export const postedRaces = (posted: PostedRotation) => Math.max(0, ...posted.boats.map((b) => b.sails.length))

/** The color of the sail a team has in a race, if the host (on techscore) or the scorer (here) gave it one. */
export function sailColor(rotation: Rotation, division: Division, entryId: number, race: number, sail: string | undefined): string | null {
  if (rotation.posted) return rotation.posted.boats.find((b) => b.division === division && b.entryId === entryId)?.colors?.[race - 1] ?? null
  const fleet = rotation.twoFleets ? fleetIn(division, race, rotation.twoFleets) : 0
  return (sail && rotation.colors?.[fleet]?.[sail]) || null
}

/** The sails' colors on techscore's rotation, for a scorer who changes that one here. */
export function postedColors(posted: PostedRotation): SailColors {
  const long = (color: string) => (color.length === 4 ? `#${[...color.slice(1)].map((c) => c + c).join('')}` : color)
  return Object.fromEntries(posted.boats.flatMap((b) => b.sails.flatMap((sail, i) => (sail && b.colors?.[i] ? [[sail, long(b.colors[i])]] : []))))
}

export interface BoatAhead {
  race: number
  sail: string
  color: string | null
  /** Which fleet it's in, where there are two. */
  fleet: string | null
  /** The boat after that and the first race in it; null if the team stays put, or the rotation ends. */
  then: { race: number; sail: string; fleet: string | null } | null
}

/** The boat a team sails in `race` and the one it moves to next. Null if the rotation doesn't cover the race. */
export function boatAhead(rotation: Rotation, division: Division, entryId: number, race: number): BoatAhead | null {
  const sailIn = (n: number) => raceSails(rotation, n).get(division)?.get(entryId)
  const sail = sailIn(race)
  if (!sail) return null
  const fleet = fleetName(rotation, division, race)
  // On this site's own rotations a boat is kept for one set at most, unless it's kept until the divisions switch or for good.
  const { twoFleets } = rotation
  const last = rotation.posted
    ? postedRaces(rotation.posted)
    : Math.max(race + Math.max(rotation.racesPerSet, twoFleets?.every ?? 0), ...(twoFleets && !twoFleets.every ? twoFleets.after.map((r) => r + 1) : []))
  let then: BoatAhead['then'] = null
  for (let n = race + 1; n <= last && !then; n++) {
    const next = sailIn(n)
    const theirs = fleetName(rotation, division, n)
    if (next && (next !== sail || theirs !== fleet)) then = { race: n, sail: next, fleet: theirs }
  }
  return { race, sail, color: sailColor(rotation, division, entryId, race, sail), fleet, then }
}
