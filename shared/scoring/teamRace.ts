/**
 * Scoring one team race (RRS 2025-2028, D3): three boats against three, and the lower total wins.
 * Pure functions: the race editor shows the winner with these as it's typed in, and the server saves what they say.
 */
import type { TeamRaceResult } from '../types/api'

export const TEAM_RACE_BOATS = 6

/** Boats that get no finishing place. They score 6, and boats that finished behind them move up one (D3.1(a), (e)). */
const NO_PLACE = ['DNS', 'DNF', 'RET'] as const
/** Points added to a boat's place (D3.1(b), (c), D3.3(b)). She keeps her place. */
const ADDED = { OCS: 10, NSC: 6, DSQ: 6 } as const
/** Scored what the committee gives: a breakdown or redress (D5.4). */
const GIVEN = ['BKD', 'RDG'] as const

/** PEN is any other penalty in points, such as one raised because the boat's team gained by it (D3.3(c)). */
export const TEAM_RACE_CODES = [...NO_PLACE, 'OCS', 'NSC', 'DSQ', 'PEN', ...GIVEN] as const
export type TeamRaceCode = (typeof TEAM_RACE_CODES)[number]

const isIn = <T extends string>(list: readonly T[], code: string | null): code is T => !!code && (list as readonly string[]).includes(code)
/** Codes whose `points` are the boat's whole score, not something added to it. */
export const givesPoints = (code: TeamRaceCode | null) => isIn(GIVEN, code)

export interface TeamRaceBoatInput {
  /** As they crossed the line. A boat that didn't finish has whichever place is left over. */
  place: number
  code: TeamRaceCode | null
  /** What the committee gave, for BKD and RDG. For any other code, points on top of what the code scores. */
  points: number | null
}

export interface TeamRaceSideInput {
  boats: TeamRaceBoatInput[]
  /** Points added to the team's total. */
  added: number | null
}

export interface TeamRaceInput {
  sides: [TeamRaceSideInput, TeamRaceSideInput]
  /** Who won, if the umpires or the regatta chair decided it instead of the points. */
  decided: TeamRaceResult | null
  /** Why it was decided, or anything else worth saying about the race. */
  note: string | null
}

export interface ScoredTeamBoat extends TeamRaceBoatInput {
  /** Her place once boats that didn't finish are taken out. Theirs are the last ones. */
  finish: number
  score: number
}

export interface ScoredTeamRace {
  /** Each side's boats in order of finish. */
  boats: [ScoredTeamBoat[], ScoredTeamBoat[]]
  totals: [number, number]
  /** What the points say. A tie only if nobody finished. */
  byPoints: TeamRaceResult
  /** On equal points, the team that doesn't have first place wins (D3.4). */
  brokenByFirst: boolean
  result: TeamRaceResult
}

function scoreBoat({ code, points }: TeamRaceBoatInput, finish: number): number {
  if (isIn(GIVEN, code)) return points ?? finish
  const base = isIn(NO_PLACE, code) ? TEAM_RACE_BOATS : finish + (code && code in ADDED ? ADDED[code as keyof typeof ADDED] : 0)
  return base + (points ?? 0)
}

export function scoreTeamRace({ sides, decided }: Pick<TeamRaceInput, 'sides' | 'decided'>): ScoredTeamRace {
  const all = sides.flatMap((side, i) => side.boats.map((boat) => ({ boat, side: i })))
  const last = (b: TeamRaceBoatInput) => Number(isIn(NO_PLACE, b.code))
  all.sort((a, b) => last(a.boat) - last(b.boat) || a.boat.place - b.boat.place)
  const scored = all.map(({ boat, side }, i) => ({ side, boat: { ...boat, finish: i + 1, score: scoreBoat(boat, i + 1) } }))

  const boatsOf = (side: number) => scored.filter((s) => s.side === side).map((s) => s.boat)
  const boats: ScoredTeamRace['boats'] = [boatsOf(0), boatsOf(1)]
  const total = (side: 0 | 1) => boats[side].reduce((sum, b) => sum + b.score, sides[side].added ?? 0)
  const totals: ScoredTeamRace['totals'] = [total(0), total(1)]

  const first = scored[0]
  const equal = Math.abs(totals[0] - totals[1]) < 0.001
  const hasFirst = first && !isIn(NO_PLACE, first.boat.code) ? first.side : null
  const byPoints = equal ? (hasFirst == null ? 'tie' : hasFirst === 0 ? 'team2' : 'team1') : totals[0] < totals[1] ? 'team1' : 'team2'
  return { boats, totals, byPoints, brokenByFirst: equal && hasFirst != null, result: decided ?? byPoints }
}

/** The places left for the other team: [1, 2, 5] leaves [3, 4, 6]. */
export const otherPlaces = (places: number[]) => Array.from({ length: TEAM_RACE_BOATS }, (_, i) => i + 1).filter((p) => !places.includes(p))

/** A team's three places as typed ("1-2-5", "125" or "5 1 2"), in order; null if it isn't three different places. */
export function parsePlaces(text: string): [number, number, number] | null {
  const digits = text.replace(/[\s,.\-–/]/g, '')
  if (!/^[1-6]{3}$/.test(digits) || new Set(digits).size < 3) return null
  return [...digits].map(Number).sort((a, b) => a - b) as [number, number, number]
}

/** "1-2-5" */
export const placesText = (boats: { finish: number }[]) => boats.map((b) => b.finish).join('-')
/** "DNF,DSQ"; null if every boat finished cleanly. */
export const codesText = (boats: { code: TeamRaceCode | null }[]) => boats.flatMap((b) => b.code ?? []).join(',') || null

const number = (n: number) => String(Math.round(n * 100) / 100)

/** Each penalty in a race, worded as techscore words them: "8 points (Orig: 2)". */
export function racePenalties(race: ScoredTeamRace, input: Pick<TeamRaceInput, 'sides'>) {
  return ([0, 1] as const).flatMap((side) => [
    ...race.boats[side].flatMap((b) => (b.code ? [{ side, type: b.code as string, amount: `${number(b.score)} points (Orig: ${b.finish})` }] : [])),
    ...(input.sides[side].added ? [{ side, type: 'PEN', amount: `+${number(input.sides[side].added!)} points` }] : []),
  ])
}
