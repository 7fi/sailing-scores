/**
 * What counts as news, and when it goes out. The database says what is true (server/db/queries/notifications.ts);
 * everything here is about time, and takes it as an argument.
 */
import type { NotificationKind, Via } from '../../shared/types/api'
import { teamZone } from '../../shared/utils/teamZone'
import { addDays, todayIn } from '../../shared/utils/weekend'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Results are news until this many days after the regatta's last day, however late it becomes final or its sailors are posted. */
export const RESULT_DAYS = 7
/** Anything else is news for this long: a claim decided, a practice added, a place on a roster. */
export const NEWS_HOURS = 48
/** Nothing goes out from 22:00 to 8:00, except about claims, where someone is waiting on someone else. */
const QUIET = { from: 22, to: 8 }
const ANY_HOUR: NotificationKind[] = ['claims']
/** A reminder this soon after the last email about a practice would be nagging. */
export const REMINDER_GAP_HOURS = 12
/** How often a manager can remind people about one practice: this many times, and this many hours apart. */
export const NUDGES = { most: 3, gapHours: 24 }
/**
 * Minutes without anything more of a kind before what there is goes out. Regattas become final one by one over
 * a Sunday evening, and a manager may add practices or people one at a time; each should be one email.
 */
const SETTLE_MINUTES: Record<NotificationKind, number> = { my_results: 0, followed_results: 60, practices: 10, rosters: 10, claims: 0, feedback: 0 }
/** But a steady trickle can't hold an email back for longer than this many times that. */
const SETTLE_LIMIT = 4

/** Tries of one email, and minutes to wait after each that failed. */
export const RETRY_MINUTES = [5, 15, 45, 135]
export const MAX_ATTEMPTS = RETRY_MINUTES.length + 1
/**
 * And no more tries this long after the first, e.g. when the server was off. The first may have arrived, and a
 * second copy a day later looks like news. It's long enough for every try with a night of quiet hours in between.
 */
const RETRY_HOURS = 20

export interface Clock {
  now: Date
  /** Of a team, for its events and people (`clockOf`), and otherwise of the site (NUXT_TIMEZONE). */
  timeZone: string
}

/** The same moment where a team is. */
export const clockOf = (team: Parameters<typeof teamZone>[0], site: Clock): Clock => ({ ...site, timeZone: teamZone(team, site.timeZone) })
/** Dates that are today or tomorrow for some team, whatever day it is at the site: Halifax is ahead of it, and Honolulu hours behind. */
export const daysAround = (site: Clock) => ({ from: addDays(today(site), -1), to: addDays(today(site), 2) })

const hoursAgo = (now: Date, hours: number) => new Date(now.getTime() - hours * HOUR)
export const today = ({ now, timeZone }: Clock) => todayIn(timeZone, now)
export const newsSince = ({ now }: Clock) => hoursAgo(now, NEWS_HOURS)
export const resultsSince = (clock: Clock) => addDays(today(clock), -RESULT_DAYS)

/** "15:30" */
export const timeOfDay = ({ now, timeZone }: Clock) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)

export function isQuiet(clock: Clock): boolean {
  const hour = Number(timeOfDay(clock).slice(0, 2))
  return hour >= QUIET.from || hour < QUIET.to
}

/** A moment as people there would say it. */
export const localTime = (now: Date, timeZone: string) => ({ date: today({ now, timeZone }), time: timeOfDay({ now, timeZone }) })

// ---------------------------------------------------------------- what is news

export interface ResultNews {
  /** The regatta's last day. */
  endDate: string
  /** When the job first saw it final. */
  seenAt: Date
  /** It was final before there were notifications. */
  silent: boolean
  /** When they linked this sailor or started to follow them, if that's known. Results from before then aren't news to them. */
  since: Date | null
}

export const isResultNews = (r: ResultNews, clock: Clock) =>
  !r.silent && r.endDate >= resultsSince(clock) && (!r.since || r.since <= r.seenAt)

export const isNews = (at: Date | null, clock: Clock) => !!at && at >= newsSince(clock)

export interface PracticeNews {
  startDate: string
  /** "15:30:00", or null for all day. */
  startTime: string | null
  /** When the job first saw it ask who's coming. */
  seenAt: Date
  silent: boolean
  /** When they were put on its roster, unless it's for everyone. */
  addedAt: Date | null
  /** When they last got a reminder from a manager. */
  nudgedAt: Date | null
}

export const hasStarted = (p: Pick<PracticeNews, 'startDate' | 'startTime'>, clock: Clock) =>
  p.startDate < today(clock) || (p.startDate === today(clock) && !!p.startTime && p.startTime.slice(0, 5) <= timeOfDay(clock))

/** Whether to ask someone who hasn't answered a practice, and whether to remind them. */
export function practiceNews(p: PracticeNews, clock: Clock): { ask: boolean; remind: boolean } {
  if (hasStarted(p, clock)) return { ask: false, remind: false }
  const asked = [p.silent ? null : p.seenAt, p.addedAt].filter((d) => d != null).sort((a, b) => b.getTime() - a.getTime())[0] ?? null
  const justHeard = [asked, p.nudgedAt].some((at) => at && at > hoursAgo(clock.now, REMINDER_GAP_HOURS))
  return { ask: isNews(asked, clock), remind: isDayBefore(p.startDate, clock) && !justHeard }
}

export const isDayBefore = (date: string, clock: Clock) => date === addDays(today(clock), 1)

// ---------------------------------------------------------------- what each notification is about

/** Names for the things people are told about, one per person and kind (`notifications.thing`). They're stored, so they can't change. */
export const things = {
  result: (regattaId: number) => `regatta:${regattaId}`,
  /** By team rather than by sailor: two followed sailors in a boat are one thing, and merging records doesn't change it. */
  teamResult: (regattaId: number, teamId: number) => `regatta:${regattaId}:team:${teamId}`,
  event: (eventId: number) => `event:${eventId}`,
  reminder: (eventId: number) => `event:${eventId}:reminder`,
  /** A manager's reminder. Each is a thing of its own. */
  nudge: (eventId: number, reminderId: number) => `event:${eventId}:nudge:${reminderId}`,
  /** A place in a regatta's lineup, given, changed or taken away when that version was published. */
  lineup: (eventId: number, version: number) => `event:${eventId}:lineup:${version}`,
  decided: (claimId: number) => `claim:${claimId}`,
  toReview: (claimId: number) => `claim:${claimId}:review`,
  requestDecided: (requestId: number) => `request:${requestId}`,
  requestToReview: (requestId: number) => `request:${requestId}:review`,
  feedback: (feedbackId: number) => `feedback:${feedbackId}`,
}

/** The regatta, event, claim, request or message a thing is about. */
export const thingId = (thing: string) => Number(thing.split(':')[1])
export const isAboutRequest = (thing: string) => thing.startsWith('request:')
export const isNudge = (thing: string) => thing.startsWith('event:') && thing.includes(':nudge:')
export const isLineup = (thing: string) => thing.startsWith('event:') && thing.includes(':lineup:')

// ---------------------------------------------------------------- when it goes out

/** The job runs this often. */
export const EVERY_MINUTES = 5

/** When something found now goes out, if nothing more of its kind comes: at the job's next run after it has settled, or once the night is over. */
export function goesOut(kind: NotificationKind, clock: Clock): Clock & { morning: boolean } {
  let now = new Date(clock.now.getTime() + (SETTLE_MINUTES[kind] + EVERY_MINUTES) * MINUTE)
  const waits = () => isQuiet({ ...clock, now }) && !ANY_HOUR.includes(kind)
  const morning = waits()
  while (waits()) now = new Date((Math.floor(now.getTime() / (15 * MINUTE)) + 1) * 15 * MINUTE)
  return { ...clock, now, morning }
}

export interface Waiting {
  userId: string
  via: Via
  kind: NotificationKind
  thing: string
  foundAt: Date
  batch: string | null
  attempts: number
  firstTryAt: Date | null
  tryAfter: Date | null
}

export type Plan =
  | { do: 'wait' }
  /** Too late to tell: the server was off, or an email's tries are used up. */
  | { do: 'drop'; rows: Waiting[]; status: 'skipped' | 'failed'; why: string }
  /** One email or notification with all of these. `batch` is set when it has been tried before. */
  | { do: 'send'; rows: Waiting[]; batch: string | null }

/** The one email or notification to send someone now, out of everything of one kind that's waiting to go to them that way. */
export function planNext(rows: Waiting[], clock: Clock): Plan {
  const { kind } = rows[0]!
  const { now } = clock

  // One that failed or was cut off goes first, with exactly what was in it. Anything newer waits its turn.
  const batch = rows.find((r) => r.batch)?.batch ?? null
  if (batch) {
    const tried = rows.filter((r) => r.batch === batch)
    const { attempts, firstTryAt, tryAfter } = tried[0]!
    if (attempts >= MAX_ATTEMPTS && (!tryAfter || tryAfter <= now)) return { do: 'drop', rows: tried, status: 'failed', why: 'Gave up after the last try.' }
    if (firstTryAt && firstTryAt < hoursAgo(now, RETRY_HOURS)) return { do: 'drop', rows: tried, status: 'failed', why: 'Too late to try again.' }
    if (tryAfter && tryAfter > now) return { do: 'wait' }
    if (isQuiet(clock) && !ANY_HOUR.includes(kind)) return { do: 'wait' }
    return { do: 'send', rows: tried, batch }
  }

  const stale = rows.filter((r) => r.foundAt < hoursAgo(now, NEWS_HOURS))
  if (stale.length) return { do: 'drop', rows: stale, status: 'skipped', why: 'Old news by the time it could be sent.' }
  if (isQuiet(clock) && !ANY_HOUR.includes(kind)) return { do: 'wait' }
  const times = rows.map((r) => r.foundAt.getTime())
  const settle = SETTLE_MINUTES[kind] * MINUTE
  const settled = now.getTime() - Math.max(...times) >= settle || now.getTime() - Math.min(...times) >= settle * SETTLE_LIMIT
  return settled ? { do: 'send', rows, batch: null } : { do: 'wait' }
}
