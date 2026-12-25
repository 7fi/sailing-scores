import { postedRaces, type Rotation } from '~~/shared/scoring/rotation'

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
 * Races to list in a rotation table: the races sailed once a regatta is final, otherwise all that
 * techscore's rotation covers, or for one set here a couple of sets past the last race sailed, and
 * at least 12, ending on a whole set.
 */
export function racesToShow(lastRace: number, final: boolean, rotation: Pick<Rotation, 'racesPerSet' | 'posted'>): number {
  if (final && lastRace) return lastRace
  if (rotation.posted) return postedRaces(rotation.posted)
  const per = rotation.racesPerSet
  return Math.ceil(Math.max(lastRace + 2 * per, 12) / per) * per
}
