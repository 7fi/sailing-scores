import type { Division } from '../scoring/types'
import { raceRanges } from '../utils/format'

/** One line of an entry's record of participation in one division: who sailed which races, in which role. */
export interface RpLineInput {
  sailorId: number
  role: 'skipper' | 'crew'
  races: number[]
}

export interface RpContext {
  /** Race numbers that exist in this division, or in team racing the ones this team sailed. */
  raceNumbers: number[]
  teamRacing?: boolean
  /** Crews per boat (boat_classes.crew_count). 0 means singlehanded. */
  crewCount: number
  /** Sailors allowed on this entry (the team's roster for the season), by id, with display names. */
  roster: Map<number, string>
}

/**
 * Check one division of one entry's RP: sailors from the roster, races that exist,
 * at most one skipper and `crewCount` crews in each race, and nobody in the boat twice in a race.
 */
export function validateRp(lines: RpLineInput[], ctx: RpContext): string[] {
  const errors: string[] = []
  const existing = new Set(ctx.raceNumbers)
  const name = (id: number) => ctx.roster.get(id) ?? `Sailor ${id}`
  const skippers = new Map<number, number[]>()
  const crews = new Map<number, number[]>()
  const inRace = new Map<string, string>()
  const doubled = new Map<string, number[]>()

  for (const line of lines) {
    if (!ctx.roster.has(line.sailorId)) {
      errors.push(`${name(line.sailorId)} is not on the team's roster this season.`)
      continue
    }
    if (line.role === 'crew' && ctx.crewCount === 0) {
      errors.push('This boat class has no crew.')
      continue
    }
    if (!line.races.length) errors.push(`Choose the races ${name(line.sailorId)} sailed.`)
    const missing = line.races.filter((n) => !existing.has(n))
    if (missing.length) errors.push(ctx.teamRacing ? `Race ${missing.join(', ')} is not one this team has sailed.` : `Race ${missing.join(', ')} has not been sailed in this division.`)

    for (const n of line.races) {
      if (!existing.has(n)) continue
      const key = `${n}:${line.sailorId}`
      const prior = inRace.get(key)
      if (prior) {
        const what = `${name(line.sailorId)} is ${prior === line.role ? `listed twice as ${line.role}` : 'both skipper and crew'}`
        doubled.set(what, [...(doubled.get(what) ?? []), n])
        continue
      }
      inRace.set(key, line.role)
      const byRace = line.role === 'skipper' ? skippers : crews
      byRace.set(n, [...(byRace.get(n) ?? []), line.sailorId])
    }
  }

  for (const [what, races] of doubled) errors.push(`${what} in ${races.length > 1 ? 'races' : 'race'} ${raceRanges(races)}.`)

  const tooMany = (byRace: Map<number, number[]>, most: number, say: (ids: number[]) => string) => {
    const over = [...byRace].filter(([, ids]) => ids.length > most).sort((a, b) => a[0] - b[0])
    for (const [, same] of Map.groupBy(over, ([, ids]) => [...ids].sort((a, b) => a - b).join())) {
      const races = same.map(([n]) => n)
      errors.push(`${races.length > 1 ? 'Races' : 'Race'} ${raceRanges(races)} ${races.length > 1 ? 'have' : 'has'} ${say(same[0]![1])}${races.length > 1 ? ' Say who sailed which.' : ''}`)
    }
  }
  tooMany(skippers, 1, (ids) => `${ids.length} skippers: ${ids.map(name).join(', ')}.`)
  tooMany(crews, ctx.crewCount, (ids) => `${ids.length} crews; the boat takes ${ctx.crewCount}.`)
  return errors
}

/** Nobody can be in two of a team's three boats in one team race. */
export function inTwoBoats(boats: Partial<Record<Division, RpLineInput[]>>, roster: Map<number, string>): string[] {
  const aboard = (Object.entries(boats) as [Division, RpLineInput[]][]).flatMap(([boat, lines]) =>
    lines.flatMap((l) => l.races.map((race) => ({ boat, race, sailorId: l.sailorId }))),
  )
  return [...Map.groupBy(aboard, (a) => `${a.race}:${a.sailorId}`).values()]
    .map((places) => ({ ...places[0]!, boats: [...new Set(places.map((p) => p.boat))].sort() }))
    .filter((p) => p.boats.length > 1)
    .sort((a, b) => a.race - b.race)
    .map((p) => `${roster.get(p.sailorId) ?? `Sailor ${p.sailorId}`} is in boats ${p.boats.join(' and ')} in race ${p.race}.`)
}

/** Someone on the roster who's also down to sail somewhere they can't be as well. */
export interface AlsoSailing {
  sailorId: number
  /** Another boat of the college at this regatta ("Huskies 2"), or another regatta on the same days. */
  entry?: string
  regatta?: string
}

export interface LineupContext {
  roster: Map<number, string>
  /** Every division races at once, so race 3 of A and of B are the same race. */
  combined: boolean
  elsewhere: AlsoSailing[]
}

/**
 * How far race numbers can overlap when someone moves from one division to another. Divisions take turns
 * every race or few races, so A's race 4 can be before B's race 3.
 */
const TURNS = 2

/**
 * What a team's lineup breaks in ICSA's rules on substitutions, PR 14(b), at a fleet racing regatta. At a team racing
 * one only the last applies, since pairs can change boats every race: give it everyone as one division.
 *  - a skipper can't sail in another division afterwards
 *  - a crew can move to another division once, as skipper or crew, and then has to stay there
 *  - nobody can sail for two of a college's teams, or go to a regatta before their last one is over
 *
 * These are warnings, not errors: the record of participation has to say who really sailed, and a regatta
 * chair can approve an emergency substitute (PR 14(c)).
 */
export function lineupWarnings(divisions: Partial<Record<Division, RpLineInput[]>>, { roster, combined, elsewhere }: LineupContext): string[] {
  const sailed = new Map<number, Map<Division, { skippered: boolean; first: number; last: number }>>()
  for (const [division, lines = []] of Object.entries(divisions) as [Division, RpLineInput[]][]) {
    for (const line of lines) {
      if (!line.races.length) continue
      const theirs = sailed.get(line.sailorId) ?? new Map()
      const before = theirs.get(division)
      theirs.set(division, {
        skippered: line.role === 'skipper' || !!before?.skippered,
        first: Math.min(...line.races, before?.first ?? Infinity),
        last: Math.max(...line.races, before?.last ?? 0),
      })
      sailed.set(line.sailorId, theirs)
    }
  }

  const warnings: string[] = []
  for (const [id, theirs] of sailed) {
    const name = roster.get(id) ?? `Sailor ${id}`
    const [a, b] = [...theirs.keys()].sort()
    if (theirs.size > 2) warnings.push(`${name} sails in ${theirs.size} divisions. A crew can change division once (PR 14(b)(ii)).`)
    else if (a && b) {
      const moved = (from: Division, to: Division) => theirs.get(from)!.last < theirs.get(to)!.first + (combined ? 0 : TURNS)
      const orders = ([[a, b], [b, a]] as const).filter(([from, to]) => moved(from, to))
      const skippered = [a, b].filter((d) => theirs.get(d)!.skippered)
      if (!orders.some(([from]) => !theirs.get(from)!.skippered)) {
        warnings.push(
          skippered.length
            ? `${name} skippers in ${skippered.join(' and ')}, so can't sail in ${skippered.length > 1 ? 'both' : `${skippered[0] === a ? b : a} afterwards`} (PR 14(b)(i)).`
            : `${name} goes back and forth between ${a} and ${b}. A crew can change division once (PR 14(b)(ii)).`,
        )
      }
    }
    for (const other of elsewhere) {
      if (other.sailorId !== id) continue
      if (other.entry) warnings.push(`${name} also sailed for ${other.entry} here. Nobody can sail for two of a college's teams (PR 14(b)(iii)).`)
      if (other.regatta) warnings.push(`${name} also sailed at ${other.regatta} on these days. A regatta has to be over before going to another (PR 14(b)).`)
    }
  }
  return [...new Set(warnings)]
}

/**
 * Parse a race list as a scorer types it: "1-4, 7, 9-10", or nothing or "*" for every race in `all`.
 * Returns sorted unique numbers, or null if the text isn't a race list.
 */
export function parseRaceList(text: string, all: number[] = []): number[] | null {
  if (!text.trim() || text.trim() === '*') return [...all].sort((x, y) => x - y)
  const out = new Set<number>()
  const parts = text.split(/[\s,]+/).filter(Boolean)
  for (const part of parts) {
    const m = /^(\d+)(?:[-–](\d+))?$/.exec(part)
    if (!m) return null
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    if (a < 1 || b < a || b - a > 200) return null
    for (let n = a; n <= b; n++) out.add(n)
  }
  return [...out].sort((x, y) => x - y)
}
