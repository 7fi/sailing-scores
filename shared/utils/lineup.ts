/**
 * Who sails where at a regatta. The lineup editor and the server both use this, so a change shows at once and comes out
 * the same.
 */
import { DIVISIONS, type Division } from '../scoring/types'
import { normalizeForMatch } from './match'
import { addDays, weekOf } from './weekend'

export type LineupRole = 'skipper' | 'crew'
/** A seat. In team racing the divisions are the team's three boats. */
export interface Seat {
  /** Which of the college's teams, from 1. */
  team: number
  division: Division
  role: LineupRole
  /** From 1. Tells the crews of one boat apart. */
  number: number
}
/** A seat as text, "2-B-crew-1", or 'reserve' for someone who comes along without one. */
export type Place = string
export const RESERVE = 'reserve'
export const PLACE_PATTERN = /^(?:reserve|[1-9]-[A-D]-(?:skipper-1|crew-[1-9]))$/

export const seatPlace = (s: Seat): Place => `${s.team}-${s.division}-${s.role}-${s.number}`
/** Null for a reserve. */
export function parsePlace(place: Place): Seat | null {
  if (place === RESERVE) return null
  const [team, division, role, number] = place.split('-')
  return { team: Number(team), division: division as Division, role: role as LineupRole, number: Number(number) }
}

export interface Placed<P> {
  person: P
  place: Place
}

/** How many seats there are. */
export interface LineupShape {
  racing: 'fleet' | 'team' | 'singlehanded'
  teams: number
  divisions: number
  /** In each boat, without the skipper. */
  crews: number
}
export const MAX_TEAMS = 9
export const MAX_CREWS = 9

export function seatsOf({ teams, divisions, crews }: LineupShape): Seat[] {
  return Array.from({ length: teams }, (_, t) => t + 1).flatMap((team) =>
    DIVISIONS.slice(0, divisions).flatMap((division): Seat[] => [
      { team, division, role: 'skipper', number: 1 },
      ...Array.from({ length: crews }, (_, i): Seat => ({ team, division, role: 'crew', number: i + 1 })),
    ]),
  )
}

/** The boats, each with its seats: a skipper and the crews. */
export const boatsOf = (shape: LineupShape): (Pick<Seat, 'team' | 'division'> & { seats: Seat[] })[] =>
  [...Map.groupBy(seatsOf(shape), (s) => `${s.team}-${s.division}`).values()].map((seats) => ({ team: seats[0]!.team, division: seats[0]!.division, seats }))

/** The shape with room for everyone who has a seat: a regatta can turn out smaller than its lineup. */
export function withEveryone(shape: LineupShape, placed: Placed<unknown>[]): LineupShape {
  const seats = placed.flatMap((p) => parsePlace(p.place) ?? [])
  return {
    ...shape,
    teams: Math.max(shape.teams, ...seats.map((s) => s.team)),
    divisions: Math.max(shape.divisions, ...seats.map((s) => DIVISIONS.indexOf(s.division) + 1)),
    crews: Math.max(shape.crews, ...seats.map((s) => (s.role === 'crew' ? s.number : 0))),
  }
}

/** Seats with someone in them, of all there are. Reserves have none. */
export function filledSeats(shape: LineupShape, placed: Placed<unknown>[]) {
  const taken = new Set(placed.map((p) => p.place))
  const seats = seatsOf(shape)
  return { filled: seats.filter((s) => taken.has(seatPlace(s))).length, seats: seats.length }
}

type Keyed = { key: string }

/**
 * Put someone in a seat or among the reserves, or take them out (null). Whoever was in the seat gets the place this person
 * came from, or none if they weren't in the lineup.
 */
export function movePlaced<P extends Keyed>(placed: Placed<P>[], person: P, to: Place | null): Placed<P>[] {
  const from = placed.find((p) => p.person.key === person.key)?.place
  if (to !== null && to === from) return placed
  const others = placed.filter((p) => p.person.key !== person.key)
  if (to === null) return others
  const before = to === RESERVE ? undefined : others.find((p) => p.place === to)
  if (!before) return [...others, { person, place: to }]
  return [...others.filter((p) => p !== before), { person, place: to }, ...(from ? [{ person: before.person, place: from }] : [])]
}

/** What's different between two lineups, for telling the people it's about and nobody else. */
export function lineupChanges<P extends Keyed>(before: Placed<P>[], after: Placed<P>[]): { added: P[]; moved: P[]; removed: P[] } {
  const was = new Map(before.map((p) => [p.person.key, p.place]))
  const is = new Set(after.map((p) => p.person.key))
  return {
    added: after.filter((p) => !was.has(p.person.key)).map((p) => p.person),
    moved: after.filter((p) => was.has(p.person.key) && was.get(p.person.key) !== p.place).map((p) => p.person),
    removed: before.filter((p) => !is.has(p.person.key)).map((p) => p.person),
  }
}

/** Who else is in someone's boat, the skipper first. */
export function sailsWith<P extends Keyed>(placed: Placed<P>[], place: Place): P[] {
  const boat = parsePlace(place)
  if (!boat) return []
  return placed
    .filter((p) => p.place !== place && p.place.startsWith(`${boat.team}-${boat.division}-`))
    .sort((a, b) => b.place.localeCompare(a.place))
    .map((p) => p.person)
}

/** "A skipper", "Boat B crew", "Team 2, A crew", "Skipper", "Reserve". At a singlehanded regatta every seat is a boat of its own. */
export function placeLabel(place: Place, shape: LineupShape): string {
  const seat = parsePlace(place)
  if (!seat) return 'Reserve'
  if (shape.racing === 'singlehanded') return shape.teams > 1 ? `Boat ${seat.team}` : 'Sailing'
  const boat = shape.racing === 'team' ? `Boat ${seat.division} ` : shape.divisions > 1 ? `${seat.division} ` : ''
  const label = `${boat}${seat.role}`
  const team = shape.teams > 1 ? `Team ${seat.team}, ` : ''
  return team ? `${team}${label[0]!.toLowerCase() === label[0] ? label : label.replace(/^Boat/, 'boat')}` : label[0]!.toUpperCase() + label.slice(1)
}

/** The lineup to paste somewhere else: into techscore, a message or an email. */
export function lineupText(placed: Placed<{ key: string; name: string; gradYear: number | null }>[], shape: LineupShape): string {
  const at = new Map(placed.map((p) => [p.place, p.person]))
  const name = (p: { name: string; gradYear: number | null } | undefined) => (p ? `${p.name}${p.gradYear ? ` '${String(p.gradYear).slice(-2)}` : ''}` : '(nobody yet)')
  const lines = boatsOf(withEveryone(shape, placed)).flatMap(({ team, division, seats }) => {
    const heading = shape.teams > 1 && division === 'A' && shape.racing !== 'singlehanded' ? [`Team ${team}`] : []
    const label = shape.racing === 'singlehanded' ? '' : shape.racing === 'team' ? `Boat ${division}: ` : shape.divisions > 1 ? `${division}: ` : ''
    return [...heading, `${label}${seats.map((s) => name(at.get(seatPlace(s)))).join(', ')}`]
  })
  const reserves = placed.filter((p) => p.place === RESERVE).map((p) => name(p.person))
  return [...lines, ...(reserves.length ? [`Reserves: ${reserves.join(', ')}`] : [])].join('\n')
}

/**
 * Crews a boat takes from what the schedule calls it: "Colgate 26s", "FJs & 420s". The most of those named, or null when
 * it's none we know.
 */
export function crewsOnBoats(text: string | null, classes: { name: string; crews: number }[]): number | null {
  if (!text) return null
  const plain = (s: string) => normalizeForMatch(s).replaceAll(' ', '').replace(/s$/, '')
  const known = new Map(classes.map((c) => [plain(c.name), c.crews]))
  // "J/70" is one boat, and "FJ/420" two.
  const names = [text, ...text.split(/,|&|\band\b/i), ...text.split(/,|&|\band\b|\//i)].map(plain)
  const crews = names.flatMap((n) => known.get(n) ?? [])
  return crews.length ? Math.max(...crews) : null
}

// ---------------------------------------------------------------- days and weekends

type Days = { startDate: string; endDate: string }

export const datesOverlap = (a: Days, b: Days) => a.startDate <= b.endDate && b.startDate <= a.endDate

/** A regatta's weekends, by their Saturdays: nearly always one. Whoever can't make a weekend can't sail that week. */
export function weekendsOf({ startDate, endDate }: Days): string[] {
  const weekends: string[] = []
  for (let saturday = addDays(weekOf(startDate).start, 5); addDays(saturday, -5) <= endDate; saturday = addDays(saturday, 7)) weekends.push(saturday)
  return weekends
}

/** What someone's answers for each of a regatta's weekends come to: one they can't make is enough, and one they haven't answered leaves it open. */
export function answerFor<A extends { free: boolean }>(answers: (A | undefined)[]): A | null {
  return answers.find((a) => a && !a.free) ?? (answers.every((a) => a) ? (answers[0] ?? null) : null)
}
