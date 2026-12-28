/** An event as a schedule sheet lists it, whichever sheet and layout it came from. */
import type { RegattaType } from '../../../shared/types/api'
import type { ScheduleSource } from '../../../shared/types/schedule'

/** Conferences by the abbreviations the sheets use. NWICSA's teams are PCCSC's there. */
export const CONFERENCES = ['MAISA', 'MCSA', 'NEISA', 'PCCSC', 'SAISA', 'SEISA'] as const
export type Conference = (typeof CONFERENCES)[number]

export type TeamStatus = 'scheduled' | 'alternate' | 'dropped'

export interface ListedTeam {
  /** The sheet's code without the boat's number: "UCSB". */
  code: string
  /** Whose list of berths it was in. */
  conference: Conference | null
  /** Which of the school's boats, from 1. */
  boat: number
  status: TeamStatus
  droppedOn: string | null
}

export type Racing = 'fleet' | 'team' | 'match' | 'singlehanded'

export interface ListedEvent {
  source: ScheduleSource
  tab: string
  /** "s27", from the date. */
  season: string
  /** The same every time the sheet is read, as long as the event keeps its name and season: "s27/peter-wenner". */
  key: string
  /** Without its host. */
  name: string
  /** Null when the sheet doesn't say. */
  women: boolean | null
  racing: Racing
  combined: boolean
  divisions: number | null
  type: RegattaType
  /** Who hosts, as written: "USF/ECK". */
  host: string | null
  /** Where, if that's not the host: "Mission Bay". */
  place: string | null
  start: string
  end: string
  /** The dates aren't at a weekend, which in these sheets is usually last year's date left standing. */
  oddDates: boolean
  cancelled: boolean
  /** When to report on the first day and on later ones: "10:30". */
  report: string | null
  reportLater: string | null
  startTime: string | null
  deadline: string | null
  deadlineText: string | null
  format: string | null
  boats: string | null
  notes: string | null
  teams: ListedTeam[]
  /** How many berths each conference has, where the sheet says. */
  berths: { conference: Conference; berths: number }[]
  /** Berths nobody has taken, where the sheet says. */
  open: number | null
}
