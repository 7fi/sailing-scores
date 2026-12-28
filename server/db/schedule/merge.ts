/** What several sheets say about one regatta, put together: ICSA's word first, then the host's conference's, then the others'. */
import type { ScheduleSource } from '../../../shared/types/schedule'
import { teamOf } from './codes'
import type { Conference, ListedEvent, ListedTeam } from './event'
import { SOURCES, conferenceOf } from './sources'
import { parseDeadline } from './text'

export interface MergedSchedule {
  /** The sheet the rest is told from, to link to. */
  source: ScheduleSource
  start: string
  end: string
  report: string | null
  reportLater: string | null
  startTime: string | null
  deadline: string | null
  deadlineText: string | null
  format: string | null
  boats: string | null
  place: string | null
  notes: string | null
  cancelled: boolean
  berths: { conference: Conference; berths: number }[]
  teams: ListedTeam[]
}

/** The events in the order they count. */
export function inOrder<T extends { source: ScheduleSource }>(events: T[], hostConferences: (string | null)[]): T[] {
  const rank = (s: ScheduleSource) => {
    const conference = conferenceOf(s)
    return (conference && !hostConferences.includes(conference) ? 100 : 0) + SOURCES.indexOf(s)
  }
  return [...events].sort((a, b) => rank(a.source) - rank(b.source))
}

/** `events` in the order they count. */
export function mergeEvents(events: ListedEvent[]): MergedSchedule {
  const first = events[0]!
  const say = <K extends keyof ListedEvent>(key: K) => (events.find((e) => e[key] != null)?.[key] ?? null) as ListedEvent[K] | null
  // Times that belong together come from one sheet.
  const times = events.find((e) => e.report || e.reportLater)
  const deadline = events.find((e) => e.deadline) ?? events.find((e) => e.deadlineText)
  // Dates that aren't at a weekend are often last year's, so another sheet's that are count for more.
  const dates = (first.oddDates && events.find((e) => !e.oddDates)) || first
  return {
    source: first.source,
    start: dates.start,
    end: dates.end,
    report: times?.report ?? null,
    reportLater: times?.reportLater ?? null,
    startTime: say('startTime'),
    // "1 Month" is a month before the dates it's really on.
    deadline: deadline?.deadlineText && dates !== first ? parseDeadline(deadline.deadlineText, dates.start) : (deadline?.deadline ?? null),
    deadlineText: deadline?.deadlineText ?? null,
    format: say('format'),
    boats: say('boats'),
    place: say('place'),
    notes: say('notes'),
    cancelled: first.cancelled,
    berths: mergeBerths(events),
    teams: mergeTeams(events),
  }
}

const whose = (t: ListedTeam) => teamOf(t.code, t.conference)?.conference ?? t.conference

/**
 * Each conference's teams come whole from one sheet: ICSA's if it lists any of them, else the conference's own, else the first
 * that does. A conference picks its teams on its own sheet first, so theirs can be there before ICSA's has them.
 */
function mergeTeams(events: ListedEvent[]): ListedTeam[] {
  const lists = events.map((e) => ({ source: e.source, teams: e.teams }))
  const conferences = [...new Set(lists.flatMap((l) => l.teams.map(whose)))]
  return conferences.flatMap((conference) => {
    const has = lists.filter((l) => l.teams.some((t) => whose(t) === conference))
    const best = has.find((l) => l.source === 'icsa') ?? has.find((l) => conferenceOf(l.source) === conference) ?? has[0]!
    return best.teams.filter((t) => whose(t) === conference).map((t) => ({ ...t, conference: conference as Conference | null }))
  })
}

function mergeBerths(events: ListedEvent[]): MergedSchedule['berths'] {
  const berths = new Map<Conference, number>()
  for (const e of [...events].reverse()) for (const b of e.berths) berths.set(b.conference, b.berths)
  return [...berths].map(([conference, n]) => ({ conference, berths: n })).sort((a, b) => a.conference.localeCompare(b.conference))
}
