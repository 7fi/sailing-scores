/**
 * Where everyone going to a regatta is likely to finish, from what's known before it. Nobody knows yet who will sail, and
 * guessing the names was tried and didn't help. What does is how good a team's boat there is likely to be, which is the
 * team's own strength and
 *
 *   - who it has left: its best two skippers and crews, once its boats at regattas that come first that weekend, and its
 *     earlier boats at this one, have taken theirs;
 *   - who it usually sends: how good those who sailed for it lately at regattas about this strong are.
 *
 * In team racing it's the team racing ranking alone. The numbers below were fitted to regattas from fall 2016 to spring 2024,
 * and `npm run expected-finish:check` says how well they do on those since.
 */
import type { RegattaSummary, RegattaType } from '../../shared/types/api'

export type Role = 'skipper' | 'crew'

/** A team's boat, and which of its boats there it is, from 1. */
export interface Boat {
  teamId: number
  boat: number
}

/** A regatta and who's in it, as far as that's known. */
export interface Field<B extends Boat = Boat> {
  name: string
  type: RegattaType
  boats: B[]
}

/** How good a team's sailors are apart from their team, best first, and what the team adds: `own_part` and `team_part`. */
export interface Squad {
  team: number | null
  skipper: number[]
  crew: number[]
}

/** Those who sailed for a team in one role at a past regatta. */
export interface Sent {
  role: Role
  daysAgo: number
  /** The regatta's (`strengthOf`). */
  strength: number
  /** How good they are on average, by races sailed. */
  own: number
}

export interface Known<B extends Boat = Boat> {
  field: Field<B>
  teamRacing: boolean
  /** The other fleet racing regattas on the same days, for the same sailors. */
  others: Field[]
  /** By team: its rating on the fleet racing ranking and, for a team racing regatta, on that one. */
  fleetRatings: Map<number, number>
  teamRatings: Map<number, number>
  squads: Map<number, Squad>
  sent: Map<number, Sent[]>
}

export interface Expected {
  /** From 1, the most likely winner. */
  place: number
  /** They finish somewhere from here to there 8 times in 10. */
  best: number
  worst: number
  /** The chance of being in the first three, from 0 to 1. */
  topThree: number
}

/** Too few boats to say much about. */
export const LEAST_BOATS = 6
/** How much of the field has to be known, and rated, before an order says something. */
export const LEAST_KNOWN = 2 / 3

/** What to take someone for who has no rating: settings.py's missing_skipper, and an average crew. */
export const STAND_IN: Record<Role, number> = { skipper: -37, crew: 0 }
/** What to take a team for that has none: about the middle of all of them. */
const UNKNOWN_TEAM = -250
const AVERAGE = 1500

/** First-year sailors mostly have no results yet, so there's no telling. */
export const isFirstYear = (name: string) => /first.?year|\bfresh|\bfrosh|\brookie|\bnovice/i.test(name)
const isJv = (name: string) => /\bjv\b|junior varsity/i.test(name)

const CHAMPIONSHIPS = new Set<RegattaType>(['championship', 'conference_championship', 'showcase'])
/** Where teams send their best if they can. */
const isBig = (type: RegattaType) => CHAMPIONSHIPS.has(type) || type === 'intersectional' || type === 'cross_regional'
/** Which of two regattas on a weekend a team sends its best to, before looking at how strong they are. */
const comesFirst = (r: Field) => (isFirstYear(r.name) || isJv(r.name) ? 0 : CHAMPIONSHIPS.has(r.type) ? 2 : 1)

/**
 * What a rating point is worth, times 100. A boat's odds of finishing ahead of another are e to the power of the difference
 * between them. It's worth less at small regattas, where who's sent varies more.
 */
const WEIGHTS = {
  big: { left: 0.64, sent: 0.34, teamRacing: 0.73 },
  small: { left: 0.23, sent: 0.32, teamRacing: 0.35 },
}
export const weightsFor = (type: RegattaType) => WEIGHTS[isBig(type) ? 'big' : 'small']

const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length

/** The average rating of the teams in it, each boat counting once. Null when none has one. */
export function strengthOf(boats: Boat[], ratings: Map<number, number>): number | null {
  const known = boats.flatMap((b) => ratings.get(b.teamId) ?? [])
  return known.length ? mean(known) : null
}

/** The rating of a boat with a team's best two skippers and crews, after `gone` other boats have had their pick. It's how teams are ranked. */
function withThoseLeft(squad: Squad | undefined, gone: number): number {
  const pick = (role: Role) => mean([0, 1].map((i) => squad?.[role][2 * gone + i] ?? STAND_IN[role]))
  return AVERAGE + (squad?.team ?? UNKNOWN_TEAM) + pick('skipper') + pick('crew')
}

/** The same with whoever the team has sent, the most to go by those from lately and from regattas about as strong. */
function withThoseSent(squad: Squad | undefined, sent: Sent[], strength: number): number {
  const usual = (role: Role) => {
    // It starts with a stand-in, who counts for less the more there is to go by.
    let [total, weight] = [0.7 * STAND_IN[role], 0.7]
    for (const s of sent) {
      if (s.role !== role) continue
      const w = Math.exp(-s.daysAgo / 60 - Math.abs(s.strength - strength) / 100)
      total += w * s.own
      weight += w
    }
    return total / weight
  }
  return AVERAGE + (squad?.team ?? UNKNOWN_TEAM) + usual('skipper') + usual('crew')
}

/** A team without 10 team races in a year has no rating. This is what its fleet racing comes to on that list, on average. */
const teamRacingFrom = (fleetRacing: number) => 1.53 * fleetRacing - 1198

export type Ratings = { left: number; sent: number } | { teamRacing: number }

/** How good each boat is likely to be, in rating points, in the order of the field. */
export function likelyRatings({ field, teamRacing, others, fleetRatings, teamRatings, squads, sent }: Known): Ratings[] {
  if (teamRacing) return field.boats.map((b) => ({ teamRacing: teamRatings.get(b.teamId) ?? teamRacingFrom(withThoseLeft(squads.get(b.teamId), b.boat - 1)) }))
  const strength = strengthOf(field.boats, fleetRatings) ?? AVERAGE
  const first = others.filter((o) => {
    const ahead = comesFirst(o) - comesFirst(field)
    return ahead ? ahead > 0 : (strengthOf(o.boats, fleetRatings) ?? 0) > strength + 1
  })
  const elsewhere = new Map<number, number>()
  for (const b of first.flatMap((o) => o.boats)) elsewhere.set(b.teamId, (elsewhere.get(b.teamId) ?? 0) + 1)
  return field.boats.map((b) => {
    const squad = squads.get(b.teamId)
    return { left: withThoseLeft(squad, (elsewhere.get(b.teamId) ?? 0) + b.boat - 1), sent: withThoseSent(squad, sent.get(b.teamId) ?? [], strength) }
  })
}

/** Whether enough of a field is rated to say anything about it. */
export function canExpect({ field, teamRacing, fleetRatings, teamRatings }: Known): boolean {
  const rated = field.boats.filter((b) => fleetRatings.has(b.teamId) || (teamRacing && teamRatings.has(b.teamId)))
  return field.boats.length >= LEAST_BOATS && rated.length >= field.boats.length * LEAST_KNOWN
}

/** Each boat's ratings in one number, for expectedPlaces. */
export function chancesOf(ratings: Ratings[], type: RegattaType): number[] {
  const w = weightsFor(type)
  return ratings.map((r) => ('teamRacing' in r ? w.teamRacing * r.teamRacing : w.left * r.left + w.sent * r.sent) / 100)
}

const DRAWS = 4000
/** How often each boat does better than its range, and how often worse. With this, 8 in 10 past boats finished inside theirs. */
const OUTSIDE = 0.175

/**
 * Where each boat finishes when the regatta is sailed thousands of times over: a Plackett-Luce model, where first place goes
 * to one of them by their chances, second to one of the rest, and so on. The luck is the same every time it's asked for, so
 * the numbers only change when what they're worked out from does.
 */
export function expectedPlaces(chances: number[]): Expected[] {
  const random = sequence(20_270_101)
  const boats = chances.map((_, i) => i)
  // How often each boat came in each place.
  const counts = boats.map(() => new Uint32Array(chances.length))
  const drawn = new Float64Array(chances.length)
  const order = [...boats]
  for (let d = 0; d < DRAWS; d++) {
    for (const i of boats) drawn[i] = chances[i]! - Math.log(-Math.log(random()))
    order.sort((a, b) => drawn[b]! - drawn[a]!)
    for (const place of boats) counts[order[place]!]![place]!++
  }
  const topThree = topThreeChances(chances)
  const places = new Map([...boats].sort((a, b) => chances[b]! - chances[a]! || a - b).map((boat, i) => [boat, i + 1]))
  return boats.map((i) => {
    const place = places.get(i)!
    const reached = (share: number) => {
      let sum = 0
      return counts[i]!.findIndex((n) => (sum += n) >= share * DRAWS) + 1
    }
    return {
      place,
      best: Math.min(place, reached(OUTSIDE)),
      worst: Math.max(place, reached(1 - OUTSIDE)),
      topThree: topThree[i]!,
    }
  })
}

/** The chance of each boat being first, second or third, over every way the others could take the places before it. */
function topThreeChances(chances: number[]): number[] {
  const most = Math.max(...chances)
  const odds = chances.map((c) => Math.exp(c - most))
  const all = odds.reduce((a, b) => a + b, 0)
  return odds.map((mine, i) => {
    let chance = mine / all
    odds.forEach((first, a) => {
      if (a === i) return
      const afterFirst = (first / all) / (all - first)
      chance += afterFirst * mine
      odds.forEach((second, b) => {
        if (b !== i && b !== a) chance += (afterFirst * second * mine) / (all - first - second)
      })
    })
    return Math.min(1, chance)
  })
}

/** Numbers between 0 and 1 that look random and are the same every time (mulberry32). Never 0 or 1, for the logarithms. */
function sequence(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return (((t ^ (t >>> 14)) >>> 0) + 0.5) / 4_294_967_296
  }
}

/**
 * Whether a regatta is of a kind this is for. One-division fleets
 * were tried and are too hard to tell: they're mostly several boats from each of a few schools, and a third of pairs came out the other way round.
 */
export const isForecast = (r: Pick<RegattaSummary, 'name' | 'scoring' | 'divisionCount' | 'singlehanded'>) =>
  !r.singlehanded && (r.scoring === 'team' || r.divisionCount > 1) && !/\bmatch rac/i.test(r.name) && !isFirstYear(r.name)
