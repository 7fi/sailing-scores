import type { Rotation } from '~~/shared/scoring/rotation'

const every = (n: number) => (n === 1 ? 'every race' : `every ${n} races`)

/** One sentence on how teams move between boats. */
export function rotationSummary(r: Pick<Rotation, 'style' | 'racesPerSet'>, teams: number): string {
  if (r.style === 'none') return 'No rotation: teams keep the same boat all regatta.'
  if (r.style === 'swap' && teams % 2 === 0) {
    return `Direct swap ${every(r.racesPerSet)}: teams in even sails move up one, teams in odd sails move down one.`
  }
  return `Teams move up one sail ${every(r.racesPerSet)}; the highest sail goes to the lowest.`
}

/**
 * Races to list in a rotation table: the races sailed once a regatta is final, otherwise a couple
 * of sets past the last race sailed, and at least 12, ending on a whole set.
 */
export function racesToShow(lastRace: number, final: boolean, racesPerSet: number): number {
  if (final && lastRace) return lastRace
  const n = Math.max(lastRace + 2 * racesPerSet, 12)
  return Math.ceil(n / racesPerSet) * racesPerSet
}
