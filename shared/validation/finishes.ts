import { type Division, type FinishCode, type ScoringFormat } from '../scoring/types'

/** One boat's result as a scorer enters it. A boat with neither place nor code is left out (scored DNC). */
export interface FinishInput {
  entryId: number
  division: Division
  place: number | null
  code: FinishCode | null
  assignedPoints: number | null
}

export interface RaceContext {
  format: ScoringFormat
  /** Every entry in the regatta. */
  entryIds: number[]
  /** All divisions in the regatta (fleet size in combined scoring depends on it). */
  divisionCount: number
  /** Divisions being saved: one in standard scoring, all of them in combined. */
  divisions: Division[]
}

/** Boats on the line in one race. Places run from 1 to this. */
export const raceFleetSize = (ctx: Pick<RaceContext, 'format' | 'entryIds' | 'divisionCount'>) =>
  ctx.format === 'combined' ? ctx.entryIds.length * ctx.divisionCount : ctx.entryIds.length

export const isBlankFinish = (f: Pick<FinishInput, 'place' | 'code'>) => f.place == null && f.code == null

/**
 * Check one race's finishes before saving: known boats, each once, places within the fleet and
 * unique (per division in standard scoring, across the whole fleet in combined), and assigned
 * points only for redress codes. Returns readable problems; empty means valid.
 */
export function validateRaceFinishes(finishes: FinishInput[], ctx: RaceContext): string[] {
  const errors: string[] = []
  const known = new Set(ctx.entryIds)
  const fleet = raceFleetSize(ctx)
  const seenBoats = new Set<string>()
  const seenPlaces = new Map<string, number>()

  const entered = finishes.filter((f) => !isBlankFinish(f))
  if (!entered.length) errors.push('Enter at least one finish, or delete the race.')

  for (const f of entered) {
    const boat = `${f.entryId}:${f.division}`
    if (!known.has(f.entryId)) {
      errors.push(`Entry ${f.entryId} is not in this regatta.`)
      continue
    }
    if (!ctx.divisions.includes(f.division)) {
      errors.push(`Division ${f.division} is not part of this race.`)
      continue
    }
    if (seenBoats.has(boat)) errors.push(`A boat is listed twice in division ${f.division}.`)
    seenBoats.add(boat)

    if (f.place != null) {
      if (!Number.isInteger(f.place) || f.place < 1 || f.place > fleet) {
        errors.push(`Place ${f.place} is outside 1–${fleet}.`)
      } else {
        const pool = ctx.format === 'combined' ? 'all' : f.division
        const placeKey = `${pool}:${f.place}`
        seenPlaces.set(placeKey, (seenPlaces.get(placeKey) ?? 0) + 1)
      }
    }
    if (f.assignedPoints != null) {
      if (!f.code) errors.push('Assigned points need a code.')
      else if (!(f.assignedPoints > 0) || f.assignedPoints > 999) errors.push(`Assigned points ${f.assignedPoints} are out of range.`)
    }
  }

  for (const [placeKey, count] of seenPlaces) {
    if (count < 2) continue
    const [pool, place] = placeKey.split(':')
    errors.push(pool === 'all' ? `Place ${place} is used ${count} times.` : `Place ${place} is used ${count} times in division ${pool}.`)
  }
  return errors
}
