export const DIVISIONS = ['A', 'B', 'C', 'D'] as const
export type Division = (typeof DIVISIONS)[number]

export type ScoringFormat = 'standard' | 'combined'

/** Codes scored as fleet size + 1 (RRS A5.2 / PR 22(a)). */
export const PENALTY_CODES = ['DNC', 'DNS', 'DNF', 'RET', 'OCS', 'BFD', 'UFD', 'DSQ', 'DNE', 'RAF'] as const
/** Codes scored as average or assigned points (PR 22(a)(i)–(ii), PR 23). */
export const REDRESS_CODES = ['BKD', 'RDG', 'BYE'] as const

export type PenaltyCode = (typeof PENALTY_CODES)[number]
export type RedressCode = (typeof REDRESS_CODES)[number]
export type FinishCode = PenaltyCode | RedressCode

export const isPenaltyCode = (c: string | null | undefined): c is PenaltyCode =>
  !!c && (PENALTY_CODES as readonly string[]).includes(c)
export const isRedressCode = (c: string | null | undefined): c is RedressCode =>
  !!c && (REDRESS_CODES as readonly string[]).includes(c)

/** Default team penalty per division (PR 33(a)). */
export const TEAM_PENALTY_POINTS = 20

export interface ScoringRace {
  id: number
  division: Division
  number: number
  status: 'scheduled' | 'sailed' | 'abandoned'
}

export interface ScoringFinish {
  raceId: number
  entryId: number
  /**
   * Finishing place as entered: in the division (standard) or the whole fleet (combined). It's the order boats crossed
   * the line, also with a code. Imported finishes have none with a code, and the others have moved up already.
   */
  place: number | null
  code: FinishCode | null
  /** Points set by hand: for BKD/RDG/BYE instead of the average, for a penalty code instead of fleet + 1. */
  assignedPoints: number | null
}

export interface ScoringPenalty {
  entryId: number
  division: Division
  points: number
}

export interface ScoringInput {
  format: ScoringFormat
  divisions: Division[]
  entryIds: number[]
  races: ScoringRace[]
  finishes: ScoringFinish[]
  penalties: ScoringPenalty[]
  /** Count every scored race, not only those every division sailed (some imported techscore regattas). */
  countAllRaces?: boolean
}

export interface ScoredFinish {
  raceId: number
  entryId: number
  points: number
  explanation: string | null
}

export interface DivisionResult {
  entryId: number
  division: Division
  racePoints: number
  penaltyPoints: number
  points: number
  rank: number
  tiebreakNote: string | null
}

export interface EntryResult {
  entryId: number
  points: number
  rank: number
  tiebreakNote: string | null
}

export interface ScoringOutput {
  finishes: ScoredFinish[]
  /** Races whose scores count toward results (PR 22(c): equal number per division). */
  countedRaceIds: number[]
  /** Number of races counted in each division. */
  racesCounted: number
  divisionResults: DivisionResult[]
  entryResults: EntryResult[]
}
