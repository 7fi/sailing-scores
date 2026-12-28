import { ordinal } from '../utils/format'
import {
  isPenaltyCode,
  isRedressCode,
  type ScoredFinish,
  type ScoringFinish,
  type ScoringInput,
  type ScoringRace,
} from './types'

/** Round to one decimal place to keep float sums stable. */
export const round1 = (x: number) => Math.round(x * 10) / 10

/** Nearest integer, .5 rounds up (PR 23(c)(i)). */
export const roundHalfUp = (x: number) => Math.floor(x + 0.5 + 1e-9)

/**
 * Boats on the line, used for "fleet size + 1" scores.
 * Standard: one boat per entry in each division race.
 * Combined: every division sails in one fleet (PR 21(a)(iii)).
 */
export function fleetSize(input: Pick<ScoringInput, 'format' | 'entryIds' | 'divisions'>): number {
  return input.format === 'combined' ? input.entryIds.length * input.divisions.length : input.entryIds.length
}

/** A race counts as scored once it is sailed and at least one finish was entered. */
export function scoredRaces(input: ScoringInput): ScoringRace[] {
  const withFinishes = new Set(input.finishes.map((f) => f.raceId))
  return input.races.filter((r) => r.status === 'sailed' && withFinishes.has(r.id))
}

const key = (raceId: number, entryId: number) => `${raceId}:${entryId}`

/**
 * The place each boat is scored in, from the places they crossed the line in, for boats that raced each other. When a
 * boat gets a penalty code, everyone behind it moves up one (RRS A6.1), or only those it still beats if its points were
 * set by hand. BKD, RDG and BYE move nobody (RRS A6.2). Techscore does the same.
 */
export function scoredPlaces(finishes: ScoringFinish[]): Map<ScoringFinish, number> {
  const line = finishes.filter((f) => f.place != null).sort((a, b) => a.place! - b.place!)
  const places = new Map(line.map((f) => [f, f.place!]))
  for (const f of line) {
    if (!isPenaltyCode(f.code)) continue
    const from = places.get(f)!
    const to = f.assignedPoints == null ? Infinity : Math.max(from, Math.floor(f.assignedPoints))
    for (const [other, place] of places) if (place > from && place <= to) places.set(other, place - 1)
    places.set(f, to)
  }
  return places
}

/**
 * Compute points for every boat in every scored race.
 * Boats missing from a scored race are treated as DNC.
 */
export function scoreFinishes(input: ScoringInput): ScoredFinish[] {
  const races = scoredRaces(input)
  const raceById = new Map(races.map((r) => [r.id, r]))
  const finishByKey = new Map<string, ScoringFinish>()
  for (const f of input.finishes) {
    if (raceById.has(f.raceId)) finishByKey.set(key(f.raceId, f.entryId), f)
  }
  const nPlusOne = fleetSize(input) + 1
  // Boats race those in their own division, or in combined scoring everyone with the same race number.
  const places = new Map(
    [...Map.groupBy(finishByKey.values(), (f) => (input.format === 'combined' ? raceById.get(f.raceId)!.number : f.raceId)).values()].flatMap(
      (together) => [...scoredPlaces(together)],
    ),
  )

  interface Working {
    finish: ScoringFinish
    points: number | null // null = needs average
    explanation: string | null
  }
  const working: Working[] = []

  for (const race of races) {
    for (const entryId of input.entryIds) {
      const finish = finishByKey.get(key(race.id, entryId)) ?? {
        raceId: race.id,
        entryId,
        place: null,
        code: 'DNC' as const,
        assignedPoints: null,
      }
      const missing = !finishByKey.has(key(race.id, entryId))
      const place = places.get(finish) ?? null
      if (isPenaltyCode(finish.code) && finish.assignedPoints != null) {
        // A penalty scored by hand instead of fleet + 1 (techscore allows it, e.g. a DSQ under PR 22). It never helps.
        const points = Math.max(finish.assignedPoints, place ?? 0)
        const than = points > finish.assignedPoints ? `, no better than finish ${place}` : ''
        working.push({ finish, points, explanation: `${finish.code}: assigned ${finish.assignedPoints}${than}` })
      } else if (isPenaltyCode(finish.code)) {
        working.push({
          finish,
          points: nPlusOne,
          explanation: missing ? `No finish recorded: DNC (${nPlusOne})` : `${finish.code}: fleet + 1 (${nPlusOne})`,
        })
      } else if (isRedressCode(finish.code)) {
        if (finish.assignedPoints != null && place != null && place < finish.assignedPoints) {
          working.push({ finish, points: place, explanation: `${finish.code}: finish ${place} better than assigned ${finish.assignedPoints}` })
        } else if (finish.assignedPoints != null) {
          working.push({ finish, points: finish.assignedPoints, explanation: `${finish.code}: assigned ${finish.assignedPoints}` })
        } else {
          working.push({ finish, points: null, explanation: null })
        }
      } else if (place != null) {
        const explanation = place < finish.place! ? `Crossed the line ${ordinal(finish.place!)}, moved up for a penalty ahead` : null
        working.push({ finish, points: place, explanation })
      } else {
        working.push({ finish, points: nPlusOne, explanation: `No place or code: DNC (${nPlusOne})` })
      }
    }
  }

  // Averages (PR 23(c)(i)): the team's average of all other races in that division,
  // not counting other averaged scores, rounded .5 up, never worse than the actual finish.
  const byBoat = new Map<string, Working[]>()
  for (const w of working) {
    const division = raceById.get(w.finish.raceId)!.division
    const boat = `${w.finish.entryId}:${division}`
    if (!byBoat.has(boat)) byBoat.set(boat, [])
    byBoat.get(boat)!.push(w)
  }
  for (const boatRaces of byBoat.values()) {
    const fixed = boatRaces.filter((w) => w.points != null)
    for (const w of boatRaces) {
      if (w.points != null) continue
      const code = w.finish.code
      const place = places.get(w.finish)
      if (fixed.length === 0) {
        w.points = place ?? nPlusOne
        w.explanation = `${code}: no other races to average yet (${w.points})`
        continue
      }
      const raw = fixed.reduce((s, x) => s + x.points!, 0) / fixed.length
      const avg = roundHalfUp(raw)
      if (place != null && place < avg) {
        w.points = place
        w.explanation = `${code}: finish ${place} better than average ${avg}`
      } else {
        w.points = avg
        w.explanation = `${code}: average ${round1(raw)} → ${avg}`
      }
    }
  }

  return working.map((w) => ({
    raceId: w.finish.raceId,
    entryId: w.finish.entryId,
    points: round1(w.points!),
    explanation: w.explanation,
  }))
}

/**
 * PR 22(c): only races completed by every division count, so each division
 * counts its first k scored races, where k is the smallest count in any division.
 * With `countAllRaces` (regattas imported from techscore that were scored that way) every
 * scored race counts, and racesCounted is the largest count in any division.
 */
export function countedRaces(input: ScoringInput): { racesCounted: number; races: ScoringRace[] } {
  const scored = scoredRaces(input)
  const byDivision = input.divisions.map((d) =>
    scored.filter((r) => r.division === d).sort((a, b) => a.number - b.number),
  )
  const counts = byDivision.map((rs) => rs.length)
  if (input.countAllRaces) return { racesCounted: counts.length ? Math.max(...counts) : 0, races: byDivision.flat() }
  const k = counts.length ? Math.min(...counts) : 0
  return { racesCounted: k, races: byDivision.flatMap((rs) => rs.slice(0, k)) }
}
