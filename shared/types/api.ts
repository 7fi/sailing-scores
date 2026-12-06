/**
 * Shapes returned by the public API (server/api). Shared so pages and components
 * can type their props without importing server code.
 */
import type { Division, FinishCode } from '../scoring'

export type RegattaStatus = 'scheduled' | 'in_progress' | 'final'
export type RegattaType =
  | 'championship'
  | 'conference_championship'
  | 'intersectional'
  | 'two_conference'
  | 'conference'
  | 'promotional'
  | 'personal'

/** Enough of a team to link to it and show its burgee (served at /burgees/{slug}). */
export interface TeamRef {
  slug: string
  schoolName: string
}

/** What a regatta looks like in any list (home, season, venue, team pages). */
export interface RegattaSummary {
  id: number
  slug: string
  season: string
  name: string
  startDate: string
  endDate: string
  status: RegattaStatus
  type: RegattaType
  scoring: 'standard' | 'combined'
  participant: 'coed' | 'women'
  divisionCount: number
  entryCount: number
  racesCounted: number
  venue: { slug: string; name: string } | null
  boatClass: string | null
  hosts: TeamRef[]
  /** Team in first place, once scores exist. */
  leader: TeamRef | null
}

export interface HomeWeek {
  label: string
  saturday: string
  sunday: string
  regattas: RegattaSummary[]
}

export interface StandingRow {
  entryId: number
  entryName: string
  team: TeamRef
  position: number | null
  points: number | null
  tiebreakNote: string | null
  divisions: Partial<Record<Division, { position: number; points: number; penaltyPoints: number; tiebreakNote: string | null }>>
}

export interface FullScores {
  races: { id: number; division: Division; number: number; counted: boolean }[]
  finishes: {
    raceId: number
    entryId: number
    place: number | null
    code: FinishCode | null
    points: number | null
    explanation: string | null
  }[]
  penalties: { entryId: number; division: Division; type: string; points: number; comment: string | null }[]
}

export interface RpRow {
  entryId: number
  division: Division
  role: 'skipper' | 'crew'
  sailor: { slug: string; name: string; gradYear: number | null }
  races: number[]
}

/** One sailor on a team's roster for a season, with what they sailed for the team that season. */
export interface RosterRow {
  slug: string
  name: string
  gradYear: number | null
  regattas: number
  skipperRaces: number
  crewRaces: number
}

export interface TeamListItem {
  slug: string
  schoolName: string
  nickname: string
  city: string | null
  state: string | null
  conference: { slug: string; abbreviation: string; name: string } | null
}

export interface TeamRegatta {
  regatta: RegattaSummary
  entries: {
    name: string
    position: number | null
    points: number | null
    divisions: Partial<Record<Division, { position: number; points: number }>>
  }[]
}

export interface SailorResult {
  regatta: { slug: string; season: string; name: string; startDate: string; status: RegattaStatus; entryCount: number }
  entryName: string
  team: TeamRef
  division: Division
  role: 'skipper' | 'crew'
  /** Races this sailor sailed in this boat, with the boat's points in each. */
  races: { number: number; points: number | null }[]
  divisionPosition: number | null
  overallPosition: number | null
}

export interface SearchResults {
  regattas: { name: string; season: string; slug: string; startDate: string }[]
  teams: (TeamRef & { nickname: string })[]
  sailors: { name: string; slug: string; team: TeamRef | null; gradYear: number | null }[]
  venues: { name: string; slug: string; city: string | null }[]
}
