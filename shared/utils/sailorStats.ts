import { DIVISIONS, REDRESS_CODES, type Division, type FinishCode } from '../scoring/types'
import type { RegattaMention, SailorStats, SailorStatsGroup, SailorStatsTally, SailorRef } from '../types/api'
import { seasonOrder } from './format'
import type { Outcome } from './teamRacing'

/**
 * How a sailor finishes, over a career or any part of it. The three kinds of racing are kept apart: a fleet race
 * and a singlehanded one are about the boats beaten, a team race about whether the team won.
 *
 * Places are compared as the share of the other boats that were beaten, since 5th of 6 and 5th of 20 aren't alike.
 * As in the rankings, OCS, DSQ, DNF and the like count as beating nobody, and races they didn't start or were
 * given redress in are left out: those don't say how they sailed.
 */

export const RACING_KINDS = ['fleet', 'singlehanded', 'team'] as const
export type RacingKind = (typeof RACING_KINDS)[number]
export const WIND_GROUPS = ['light', 'medium', 'heavy', 'mixed'] as const
export type WindGroup = (typeof WIND_GROUPS)[number]
export const FLEET_GROUPS = ['small', 'medium', 'large'] as const
export type FleetGroup = (typeof FLEET_GROUPS)[number]
/** 'one' is a regatta with a single division. */
export const DIVISION_GROUPS = [...DIVISIONS, 'one'] as const

/** Everything races can be grouped by. */
export const STAT_DIMENSIONS = ['season', 'role', 'division', 'wind', 'fleet', 'venue', 'partner', 'opponent'] as const
export type StatDimension = (typeof STAT_DIMENSIONS)[number]
/** What a sailor's stats page has a table and a menu for. How many boats there were is only for comparing two sailors. */
export const STAT_FILTERS = STAT_DIMENSIONS.filter((d) => d !== 'fleet')
export type StatFilter = (typeof STAT_FILTERS)[number]
export type StatFilters = Partial<Record<StatFilter, string>>

/** Not by class of boat: where a venue has two fleets, techscore says "420/FJ" for the regatta and not who sailed which. */
const APPLIES: Record<RacingKind, readonly StatDimension[]> = {
  fleet: ['season', 'role', 'division', 'wind', 'fleet', 'venue', 'partner'],
  singlehanded: ['season', 'wind', 'fleet', 'venue'],
  // A team's three boats aren't divisions, and there are always six boats.
  team: ['season', 'role', 'wind', 'venue', 'partner', 'opponent'],
}

/** One race a sailor was in the boat for. */
export interface StatRace {
  raceId: number
  regattaId: number
  regatta: RegattaMention
  kind: RacingKind
  season: string
  role: 'skipper' | 'crew'
  /** Null where there's one division, and in team racing. */
  division: Division | null
  venue: SailorRef | null
  wind: WindGroup | null
  partners: SailorRef[]
  /** The other college, in team racing. */
  opponent: SailorRef | null
  /** Boats in the race: in combined scoring, every division's. */
  fleet: number
  place: number | null
  code: FinishCode | null
  points: number | null
  /** Team racing only. */
  outcome?: Outcome | null
}

// ---------------------------------------------------------------- groups

/** Knots, averaged over 10:00 to 16:00. Forecast models have less wind than sailors feel in the gusts, so these are lower than they'd say. */
export const WIND_LIMITS = { light: 6, heavy: 12 } as const
const windOf = (average: number): WindGroup => (average < WIND_LIMITS.light ? 'light' : average < WIND_LIMITS.heavy ? 'medium' : 'heavy')

/**
 * The wind a regatta was sailed in, by each of its days' average. Nobody knows which race was on which day, so it's
 * the average of the days, and 'mixed' if one was light and another heavy.
 */
export function regattaWind(days: { lightest: number; heaviest: number; average: number }): WindGroup {
  return windOf(days.lightest) === 'light' && windOf(days.heaviest) === 'heavy' ? 'mixed' : windOf(days.average)
}

export const FLEET_LIMITS = { small: 10, medium: 17 } as const
const fleetOf = (boats: number): FleetGroup => (boats <= FLEET_LIMITS.small ? 'small' : boats <= FLEET_LIMITS.medium ? 'medium' : 'large')

type Named = 'venue' | 'partner' | 'opponent'
/** Groups that have a name and a page or record of their own, where the others are only a kind of race. */
const NAMED: Record<Named, (r: StatRace) => SailorRef[]> = {
  venue: (r) => (r.venue ? [r.venue] : []),
  partner: (r) => r.partners,
  opponent: (r) => (r.opponent ? [r.opponent] : []),
}
const isNamed = (d: StatDimension): d is Named => d in NAMED

/** The groups a race is in: none if it isn't known, several for a boat with several crews. */
const GROUPS: Record<Exclude<StatDimension, Named>, (r: StatRace) => string[]> = {
  season: (r) => [r.season],
  role: (r) => [r.role],
  division: (r) => [r.division ?? 'one'],
  wind: (r) => (r.wind ? [r.wind] : []),
  fleet: (r) => [fleetOf(r.fleet)],
}
const groupKeys = (d: StatDimension, r: StatRace): string[] => (isNamed(d) ? NAMED[d](r).map((x) => x.slug) : GROUPS[d](r))

const ORDERS: Partial<Record<StatDimension, readonly string[]>> = {
  role: ['skipper', 'crew'],
  division: DIVISION_GROUPS,
  wind: WIND_GROUPS,
  fleet: FLEET_GROUPS,
}

// ---------------------------------------------------------------- counting

const REDRESS: readonly string[] = REDRESS_CODES
/** Didn't start, or scored without having sailed it like the others. */
export const leftOut = (r: Pick<StatRace, 'kind' | 'place' | 'code'>) =>
  r.kind !== 'team' && (r.place == null ? r.code == null || r.code === 'DNS' || r.code === 'DNC' || REDRESS.includes(r.code) : false)

/** Over the line at the start. */
export const START_CODES: readonly string[] = ['OCS', 'UFD', 'BFD']

/** The share of the other boats that were beaten, from 0 to 1; in a team race, 1 for a win and half for a tie. */
export function shareBeaten(r: Pick<StatRace, 'kind' | 'place' | 'fleet' | 'outcome'>): number {
  if (r.kind === 'team') return r.outcome === 'win' ? 1 : r.outcome === 'tie' ? 0.5 : 0
  if (r.place == null || r.fleet < 2) return 0
  return Math.max(0, (r.fleet - r.place) / (r.fleet - 1))
}

/**
 * How far off luck can put a number. Measured on every race since fall 2021: from one regatta to the next in a season,
 * the same sailor's share of boats beaten (or races won) varies by 0.17, and from race to race at one regatta by 0.22.
 */
const REGATTA_SPREAD = 0.17
const RACE_SPREAD = 0.22
/** 80% of a bell curve is within this many standard deviations. */
const EIGHTY = 1.2816

/** Where the true number is likely to be, 80% sure. Races at one regatta count for less than as many at several. */
export function likelyRange(share: number, racesPerRegatta: number[], kind: RacingKind): { low: number; high: number } {
  const n = racesPerRegatta.reduce((a, b) => a + b, 0)
  // Winning or losing is luckier than a place. Pulled towards half, so that 2 wins of 2 isn't a sure thing.
  const p = (share * n + 1) / (n + 2)
  const race = kind === 'team' ? p * (1 - p) : RACE_SPREAD ** 2
  const regattas = racesPerRegatta.reduce((sum, races) => sum + (races / n) ** 2, 0)
  const off = EIGHTY * Math.sqrt(REGATTA_SPREAD ** 2 * regattas + race / n)
  return { low: Math.max(0, share - off), high: Math.min(1, share + off) }
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)
const mean = (numbers: number[]) => (numbers.length ? sum(numbers) / numbers.length : 0)

/** Races as numbers; null if there are none to go by. */
export function tallyRaces(all: Pick<StatRace, 'regattaId' | 'kind' | 'fleet' | 'place' | 'code' | 'points' | 'outcome'>[]): SailorStatsTally | null {
  const races = all.filter((r) => !leftOut(r))
  if (!races.length) return null
  const perRegatta = [...Map.groupBy(races, (r) => r.regattaId).values()].map((same) => same.length)
  const { kind } = races[0]!
  const share = mean(races.map(shareBeaten))
  const won = (o: Outcome) => races.filter((r) => r.outcome === o).length
  return {
    races: races.length,
    regattas: perRegatta.length,
    share,
    ...likelyRange(share, perRegatta, kind),
    ...(kind === 'team'
      ? { place: null, fleet: null, firsts: 0, topThree: 0, startPenalties: 0, record: { wins: won('win'), losses: won('loss'), ties: won('tie') } }
      : {
          // A penalty is worth a place behind everyone, unless it was given other points.
          place: mean(races.map((r) => r.points ?? r.place ?? r.fleet + 1)),
          fleet: mean(races.map((r) => r.fleet)),
          firsts: races.filter((r) => r.place === 1).length,
          topThree: races.filter((r) => r.place != null && r.place <= 3).length,
          startPenalties: races.filter((r) => r.code && START_CODES.includes(r.code)).length,
          record: null,
        }),
  }
}

/** How often each code came up, most often first. */
const codes = (races: StatRace[]) =>
  [...Map.groupBy(races.filter((r) => r.code), (r) => r.code!)]
    .map(([code, same]) => ({ code, races: same.length }))
    .sort((a, b) => b.races - a.races || a.code.localeCompare(b.code))

const passes = (r: StatRace, filters: StatFilters, except?: StatDimension) =>
  STAT_FILTERS.every((d) => d === except || filters[d] == null || groupKeys(d, r).includes(filters[d]!))

/** The races in each group, in the order they're read. */
function groupsOf(dimension: StatDimension, races: StatRace[]): SailorStatsGroup[] {
  const groups = new Map<string, StatRace[]>()
  for (const r of races) {
    for (const key of groupKeys(dimension, r)) {
      const same = groups.get(key)
      if (same) same.push(r)
      else groups.set(key, [r])
    }
  }
  const names = new Map(isNamed(dimension) ? races.flatMap((r) => NAMED[dimension](r).map((x) => [x.slug, x.name])) : [])
  const order = ORDERS[dimension]
  return [...groups]
    .flatMap(([key, same]) => {
      const tally = tallyRaces(same)
      return tally ? [{ key, name: names.get(key) ?? null, ...tally }] : []
    })
    .sort((a, b) =>
      dimension === 'season'
        ? seasonOrder(a.key) - seasonOrder(b.key)
        : order
          ? order.indexOf(a.key) - order.indexOf(b.key)
          : b.races - a.races || a.name!.localeCompare(b.name!),
    )
}

/** The filters that mean something for this kind of racing. */
export const filtersFor = (kind: RacingKind, filters: StatFilters): StatFilters =>
  Object.fromEntries(STAT_FILTERS.flatMap((d) => (filters[d] == null || !APPLIES[kind].includes(d) ? [] : [[d, filters[d]]])))

export type StatChoices = { racing?: RacingKind } & StatFilters

/** The races of one kind, the one asked for or else the one they've raced most, and those of them that pass the filters. */
export function pickRaces(all: StatRace[], asked: StatChoices = {}) {
  const kinds = RACING_KINDS.flatMap((kind) => {
    const total = tallyRaces(all.filter((r) => r.kind === kind))
    return total ? [{ kind, total }] : []
  }).sort((a, b) => b.total.races - a.total.races)
  const kind = kinds.find((k) => k.kind === asked.racing)?.kind ?? kinds[0]?.kind ?? 'fleet'
  const mine = all.filter((r) => r.kind === kind)
  const filters = filtersFor(kind, asked)
  return { kinds, kind, filters, mine, picked: mine.filter((r) => passes(r, filters)) }
}

/**
 * A sailor's races in one kind of racing, as numbers. Each breakdown keeps to every filter but its own, so that with
 * A division picked it still shows what B division would.
 */
export function sailorStats(all: StatRace[], asked: StatChoices = {}): Omit<SailorStats, 'sailor' | 'highlights' | 'finishes' | 'rivals'> {
  const { kinds, kind, filters, mine, picked } = pickRaces(all, asked)
  const sailed = all.filter((r) => !leftOut(r))
  const different = (of: (r: StatRace) => string | number | undefined) => new Set(sailed.map(of).filter((x) => x != null)).size
  return {
    career: { races: sailed.length, regattas: different((r) => r.regattaId), seasons: different((r) => r.season), venues: different((r) => r.venue?.slug) },
    kinds,
    kind,
    filters,
    total: tallyRaces(picked),
    by: Object.fromEntries(
      APPLIES[kind].map((d) => [
        d,
        groupsOf(
          d,
          mine.filter((r) => passes(r, filters, d)),
        ),
      ]),
    ),
    penalties: codes(picked.filter((r) => !leftOut(r))),
    leftOut: codes(picked.filter(leftOut)),
    windKnown: picked.filter((r) => r.wind && !leftOut(r)).length,
  }
}
