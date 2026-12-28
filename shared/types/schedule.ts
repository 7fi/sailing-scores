/**
 * What the season's schedule says about a regatta before it's sailed (server/db/schedule reads it; server/db/queries/schedule.ts
 * asks for it). Who really sailed is in the regatta's entries, once techscore has them.
 */
import type { RegattaSummary, TeamRef } from './api'

/** Whose sheet: ICSA's own two, or a conference's. */
export type ScheduleSource = 'icsa' | 'offshore' | 'maisa' | 'mcsa' | 'neisa' | 'pccsc' | 'saisa' | 'seisa'

/** 'removed' was on the list, and has gone from it without being among the drops. */
export type ScheduleStanding = 'scheduled' | 'alternate' | 'dropped' | 'removed'

/** One boat of a team with a berth, waiting for one, or out. */
export interface ScheduledBoat {
  /** Null for a school that isn't on this site; `code` says which. */
  team: TeamRef | null
  code: string
  /** Which of the school's boats, from 1. */
  boat: number
  /** Only for one that dropped. */
  droppedOn: string | null
}

export interface ScheduleConference {
  /** "MAISA"; null for teams listed without one. */
  conference: string | null
  /** How many the conference has, and how many of them nobody has taken. Null when the schedule doesn't say. */
  berths: number | null
  open: number | null
  scheduled: ScheduledBoat[]
  /** In the order they'd get a berth. */
  alternates: ScheduledBoat[]
  dropped: ScheduledBoat[]
}

/** When to be there, local to the venue: "10:30". */
export interface ReportTimes {
  /** On the first day. */
  reportTime: string | null
  /** On the days after it, if there are any. */
  reportTimeLater: string | null
  /** The first race, where the schedule gives it. */
  startTime: string | null
}

export interface RegattaSchedule extends ReportTimes {
  source: ScheduleSource
  /** The sheet, for people to open. */
  url: string
  /** "Dec 28, 10:05 am EST" */
  readAt: string
  /** The last day to drop out without a penalty, if it's still ahead, and how the schedule puts it. */
  dropDeadline: string | null
  dropDeadlineText: string | null
  format: string | null
  boats: string | null
  place: string | null
  notes: string | null
  cancelled: boolean
  /** It isn't on the schedule any more. */
  gone: boolean
  conferences: ScheduleConference[]
}

/** A team's part in a regatta that isn't over: from its entries once techscore has them, and the schedule before that. */
export interface TeamStanding extends ReportTimes {
  /** Its best: a team with one boat in and another waiting is scheduled. Null when it isn't on the schedule's list, as a host may not be. */
  standing: ScheduleStanding | null
  /** Boats with a berth. */
  boats: number
  /** Boats waiting for one. */
  waiting: number
  droppedOn: string | null
  dropDeadline: string | null
  cancelled: boolean
  gone: boolean
}

/** A regatta coming up that a team is in or an alternate for. */
export interface TeamComing extends TeamStanding {
  standing: 'scheduled' | 'alternate'
  regatta: RegattaSummary
}

// ---------------------------------------------------------------- /admin/schedule

/** An event on a sheet, as listed in a report. */
export interface ReportEvent {
  source: ScheduleSource
  name: string
  startDate: string
  endDate: string
  host: string | null
  /** What changed or why it wasn't used. */
  note?: string
}

/** What one reading of the schedule found and did. */
export interface ScheduleReport {
  /** Events read from each tab, or why it couldn't be read. */
  tabs: { source: ScheduleSource; gid: string; name: string; events: number; error: string | null }[]
  added: ReportEvent[]
  /** Events found to be a regatta that was already here. */
  attached: ReportEvent[]
  changed: ReportEvent[]
  gone: ReportEvent[]
  /** On a sheet but not matched, and not a kind that's added by itself. */
  unmatched: ReportEvent[]
  unknownCodes: { source: ScheduleSource; code: string; events: string[] }[]
  /** Why part of the reading was left out, such as a sheet that lost most of its events. */
  warnings: string[]
  requests: number
}

/** A regatta on /admin/schedule, and where this site has it from: "techscore", "ICSA", "SAISA", or "made here". */
export interface ScheduleRegatta {
  regatta: RegattaSummary
  from: string
}

/** Two regattas that may be the same one. Joining them moves everything from `gone` to `keep`. */
export interface ScheduleDuplicate {
  keep: ScheduleRegatta
  gone: ScheduleRegatta
}

export type StoredReportEvent = ReportEvent & { id: number }

/** A regatta with the events that were found to be it, when it isn't just one event's. */
export interface ScheduleJoin extends ScheduleRegatta {
  events: StoredReportEvent[]
}

/** A coming event that no regatta was found or added for; its `note` says why. */
export interface ScheduleUnmatched {
  event: StoredReportEvent
  like: RegattaSummary[]
}

export interface AdminSchedule {
  /** When the sheets were last read, "Dec 28, 10:05 am EST"; null before the first time. */
  readAt: string | null
  finished: boolean
  report: ScheduleReport | null
  duplicates: ScheduleDuplicate[]
  unmatched: ScheduleUnmatched[]
  joins: ScheduleJoin[]
  /** Coming regattas to choose from. `scheduled` ones are here only because of the schedule, and can go into another. */
  regattas: { id: number; name: string; startDate: string; endDate: string; scheduled: boolean }[]
}
