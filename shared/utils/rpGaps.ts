/** What's missing from a team's RP: the races it sailed with no skipper or no crew named. */
import type { Division } from '../scoring/types'
import { raceRanges } from './format'

/** A boat in a race the team sailed, and whether anyone is named for each part of its crew. */
export interface RaceAboard {
  division: Division
  number: number
  skipper: boolean
  /** Also true when the boat takes no crew. How many there were can't be told: bigger boats go with fewer than they could. */
  crew: boolean
}
export interface RpGap {
  division: Division
  who: 'skipper' | 'crew' | 'both'
  races: number[]
}
export interface RpMissing {
  gaps: RpGap[]
  /** Nobody is named for any race at all. */
  nobody: boolean
}

/** Null when everyone is named, or nothing has been sailed. */
export function rpMissing(races: RaceAboard[]): RpMissing | null {
  const gaps = new Map<string, RpGap>()
  for (const r of races.toSorted((a, b) => a.division.localeCompare(b.division) || a.number - b.number)) {
    if (r.skipper && r.crew) continue
    const who = r.skipper ? 'crew' : r.crew ? 'skipper' : 'both'
    const key = r.division + who
    gaps.set(key, { division: r.division, who, races: [...(gaps.get(key)?.races ?? []), r.number] })
  }
  if (!gaps.size) return null
  return { gaps: [...gaps.values()], nobody: races.every((r) => !r.skipper) }
}

/** "B crew, races 5–8; A skipper, race 3", or "nobody yet". In team racing the divisions are boats. */
export function missingText({ gaps, nobody }: RpMissing, { divisions, teamRacing }: { divisions: number; teamRacing: boolean }): string {
  if (nobody) return 'nobody yet'
  const label = ({ division, who, races }: RpGap) => {
    const boat = teamRacing ? `boat ${division} ` : divisions > 1 ? `${division} ` : ''
    return `${boat}${who === 'both' ? 'skipper and crew' : who}, ${races.length === 1 ? 'race' : 'races'} ${raceRanges(races)}`
  }
  return gaps.map(label).join('; ')
}

/** The sync goes on reading a regatta for this many days after it starts, so RP that comes in later isn't seen. */
export const RP_DAYS = 14
/** RP handed in to techscore has nearly always shown up there this many days after a regatta's last. */
const RP_LAG_DAYS = 3

/**
 * Whether to ask for missing RP. It's due before protest time ends on the last day. After that, RP that techscore doesn't show
 * is most likely handed in and on its way, until it has had the time to arrive.
 */
export function asksForRp({ endDate, scoredHere }: { endDate: string; scoredHere: boolean }, today: string): boolean {
  const days = (Date.parse(today) - Date.parse(endDate)) / 86_400_000
  return days === 0 || (days > 0 && (scoredHere || days >= RP_LAG_DAYS))
}
