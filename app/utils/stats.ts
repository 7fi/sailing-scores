import type { SailorStatsGroup } from '~~/shared/types/api'
import { seasonName } from '~~/shared/utils/format'
import { FLEET_LIMITS, WIND_LIMITS, type FleetGroup, type RacingKind, type StatDimension, type WindGroup } from '~~/shared/utils/sailorStats'

/** What the stats pages call things. */

export const racingKinds: Record<RacingKind, string> = { fleet: 'Fleet racing', singlehanded: 'Singlehanded', team: 'Team racing' }

export const statHeadings: Record<StatDimension, string> = {
  season: 'Season',
  role: 'Role',
  division: 'Division',
  wind: 'Wind',
  fleet: 'Boats in the race',
  boat: 'Boat',
  venue: 'Venue',
  partner: 'Partner',
  opponent: 'Opponent',
}
/** The choice of not choosing, in a menu. */
export const statAnything: Record<StatDimension, string> = {
  season: 'All seasons',
  role: 'Skipper and crew',
  division: 'All divisions',
  wind: 'Any wind',
  fleet: 'Any number of boats',
  boat: 'All boats',
  venue: 'All venues',
  partner: 'All partners',
  opponent: 'All opponents',
}

const WINDS: Record<WindGroup, { name: string; note: string }> = {
  light: { name: 'Light', note: `under ${WIND_LIMITS.light} kt` },
  medium: { name: 'Medium', note: `${WIND_LIMITS.light} to ${WIND_LIMITS.heavy} kt` },
  heavy: { name: 'Heavy', note: `${WIND_LIMITS.heavy} kt or more` },
  mixed: { name: 'Mixed', note: 'light and heavy days' },
}
const FLEETS: Record<FleetGroup, string> = {
  small: `Up to ${FLEET_LIMITS.small}`,
  medium: `${FLEET_LIMITS.small + 1} to ${FLEET_LIMITS.medium}`,
  large: `${FLEET_LIMITS.medium + 1} or more`,
}

/** What a group of races is called, with a note after it for the ones that need explaining. */
export function statGroupName(dimension: StatDimension, g: Pick<SailorStatsGroup, 'key' | 'name'>): { name: string; note?: string } {
  if (dimension === 'season') return { name: seasonName(g.key) }
  if (dimension === 'role') return { name: g.key === 'crew' ? 'Crew' : 'Skipper' }
  if (dimension === 'division') return { name: g.key === 'one' ? 'Only one division' : `${g.key} division` }
  if (dimension === 'wind') return WINDS[g.key as WindGroup]
  if (dimension === 'fleet') return { name: FLEETS[g.key as FleetGroup] }
  return { name: g.name ?? g.key }
}

/** Fewer races than this say little, so they're shown fainter. */
export const FEW_RACES = 10

/** 0.644 → "64%" */
export const percent = (share: number) => `${Math.round(share * 100)}%`
/** A rare thing needs a decimal: "1.3%". */
export const finePercent = (part: number, of: number) => {
  const p = (part / of) * 100
  return p === 0 || p >= 10 ? `${Math.round(p)}%` : `${p.toFixed(1)}%`
}
export const racesText = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'race' : 'races'}`
export const regattasText = (n: number) => `${n} ${n === 1 ? 'regatta' : 'regattas'}`
