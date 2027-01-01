/** What each kind of notification says on a phone: the letters (letters.ts) in a line or two. Each takes everything of its kind there is to tell. */
import type { PushNotice } from '../../shared/types/push'
import { eventDates, timeLabel, timeRange } from '../../shared/utils/calendar'
import { FEEDBACK_SHORT } from '../../shared/utils/feedback'
import { ordinal } from '../../shared/utils/format'
import type { ClaimFact, EventFact, FeedbackFact, PlaceFact, RequestFact, ResultFact } from '../db/queries/notifications'
import { oneLine } from '../email/letter'
import { asRole, count, names, sender } from './letters'
import { clockOf, isDayBefore, type Clock } from './rules'

/** Phones show about four lines. */
const MOST_LINES = 4

const lines = (all: string[]) => (all.length > MOST_LINES ? [...all.slice(0, MOST_LINES - 1), `and ${all.length - MOST_LINES + 1} more`] : all).join('\n')
const at = ({ now }: Clock) => Math.floor(now.getTime() / 1000)

const eventPath = (e: EventFact) => `/hub/${e.team.slug}/events/${e.id}`
/** One event's page and its place among the notifications, or for several the hub of the first's team. */
const about = (events: EventFact[], what: string) =>
  events.length === 1 ? { url: eventPath(events[0]!), tag: `event-${events[0]!.id}` } : { url: `/hub/${events[0]!.team.slug}`, tag: what }

const whenWhere = (e: Pick<EventFact, 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'location'>) =>
  [eventDates(e), timeRange(e.startTime, e.endTime), e.location].filter(Boolean).join(' · ')

/** `nudged`: a manager sent for the answers, so these people have been asked before. */
export function practicesNotice(events: EventFact[], clock: Clock, nudged = false): PushNotice {
  const [first] = events as [EventFact]
  const tomorrow = events.every((e) => isDayBefore(e.startDate, clockOf(e.team, clock)))
  return {
    title: `${nudged ? 'Reminder: are' : 'Are'} you going${tomorrow ? ' tomorrow' : ''}?`,
    body: events.length === 1 ? `${first.title}, ${whenWhere(first)}` : lines(events.map((e) => [`${e.title}, ${eventDates(e)}`, e.startTime && timeLabel(e.startTime)].filter(Boolean).join(' · '))),
    ...about(events, 'practices'),
    order: at(clock),
  }
}

const OUT = "You're not in the lineup any more"

export function rostersNotice(events: PlaceFact[], clock: Clock): PushNotice {
  const [first] = events as [PlaceFact]
  const event = (e: PlaceFact) => `${e.title}, ${eventDates(e)}`
  return {
    title:
      events.length > 1
        ? `Your place at ${count(events.length, 'team event')}`
        : first.place
          ? `You're in the lineup: ${first.place}`
          : first.listed
            ? "You're on the roster"
            : OUT,
    body: events.length > 1 ? lines(events.map((e) => `${event(e)}: ${e.place ?? (e.listed ? 'on the roster' : 'not in the lineup any more')}`)) : event(first),
    ...about(events, 'rosters'),
    order: at(clock),
  }
}

export function claimsNotice(claims: ClaimFact[], requests: RequestFact[], clock: Clock): PushNotice {
  const all = [
    ...claims.map((c) =>
      c.outcome
        ? {
            title: `Your claim was ${c.outcome === 'approved' ? 'approved' : 'declined'}`,
            body: c.outcome === 'approved' ? `Your account is linked to ${c.sailor.name} now.` : `${c.sailor.name}. Talk to a manager of the team if that's a mistake.`,
            url: '/profile',
          }
        : { title: 'Sailor claim to review', body: `${oneLine(c.by.name, 100)} says they're ${c.sailor.name}.`, url: '/profile#claims' },
    ),
    ...requests.map((r) =>
      r.outcome
        ? {
            title: r.outcome === 'approved' ? `You manage ${r.team.schoolName} now` : 'Your request was turned down',
            body: r.outcome === 'approved' ? `You're ${asRole[r.role]} of the team on the site.` : `You asked to manage ${r.team.schoolName}. Talk to someone who does if that's a mistake.`,
            url: r.outcome === 'approved' ? `/hub/${r.team.slug}/manage` : '/profile',
          }
        : { title: `Request to manage ${r.team.schoolName}`, body: `${oneLine(r.by.name, 100)} asks to be ${asRole[r.role]}.`, url: '/profile#requests' },
    ),
  ]
  const [first] = all as [(typeof all)[0]]
  const one = all.length === 1 ? first : { title: `${all.length} claims and requests`, body: lines(all.map((a) => `${a.title}: ${a.body}`)), url: '/profile#claims' }
  return { ...one, tag: 'claims', order: at(clock) }
}

export function feedbackNotice(messages: FeedbackFact[], clock: Clock): PushNotice {
  const [first] = messages as [FeedbackFact]
  const one = messages.length === 1
  return {
    title: one ? `${FEEDBACK_SHORT[first.kind]} from ${sender(first)}` : `${messages.length} messages from the contact page`,
    body: one ? oneLine(first.message, 200) : lines(messages.map((f) => `${FEEDBACK_SHORT[f.kind]}: ${oneLine(f.message, 80)}`)),
    url: '/admin/feedback',
    tag: 'feedback',
    order: at(clock),
  }
}

const place = (r: ResultFact) => (r.position ? `${ordinal(r.position)} of ${r.of}` : 'final')

export function resultsNotice(whose: 'own' | 'followed', facts: ResultFact[], clock: Clock): PushNotice {
  const [first] = facts as [ResultFact]
  const regattas = new Set(facts.map((r) => r.regattaId)).size
  const at1 = regattas === 1
  const line = (r: ResultFact) => [whose === 'followed' && `${names(r.sailors)}:`, place(r), !at1 && `at ${r.regatta}`].filter(Boolean).join(' ')
  return {
    title: `${whose === 'own' ? 'Your results' : 'Results'} at ${at1 ? first.regatta : count(regattas, 'regatta')}`,
    body: lines(facts.map(line)),
    url: at1 ? `/${first.season}/${first.slug}/full-scores` : whose === 'own' ? '/profile' : '/following',
    tag: `results-${whose}`,
    order: at(clock),
  }
}

// ---------------------------------------------------------------- told right away

export interface EventTimes extends Omit<EventFact, 'id' | 'team'> {
  /** Its date is the regatta's, and its time and place are where the team meets. */
  regatta: boolean
}

/** An event was moved, or somewhere else. Null if nothing changed that someone who's going has to know: a later end doesn't count. */
export function changeNotice(event: { id: number; team: string }, before: EventTimes, after: EventTimes, clock: Clock): PushNotice | null {
  const moved = before.startDate !== after.startDate || before.endDate !== after.endDate || before.startTime !== after.startTime
  const elsewhere = before.location !== after.location
  if (!moved && !elsewhere) return null
  const was = [
    before.startDate !== after.startDate || before.endDate !== after.endDate ? whenWhere({ ...before, location: null }) : moved && (timeRange(before.startTime, before.endTime) ?? (after.regatta ? null : 'all day')),
    elsewhere && before.location,
  ].filter(Boolean)
  const now = after.regatta ? ['Meet', timeRange(after.startTime, after.endTime), after.location && `at ${after.location}`].filter(Boolean).join(' ') : whenWhere(after)
  return {
    title: `${after.title} ${moved ? (after.regatta ? 'meets at another time' : 'moved') : 'has another place'}`,
    body: [now === 'Meet' ? eventDates(after) : now, was.length && `It was ${was.join(' · ')}.`].filter(Boolean).join('\n'),
    url: `/hub/${event.team}/events/${event.id}`,
    tag: `event-${event.id}`,
    order: at(clock),
  }
}

export const calledOffNotice = (event: { id: number; team: string }, e: EventTimes, clock: Clock): PushNotice => ({
  title: e.regatta ? `${e.title} is off the team's calendar` : `${e.title} is called off`,
  body: whenWhere(e.regatta ? { ...e, startTime: null, endTime: null, location: null } : e),
  url: `/hub/${event.team}`,
  tag: `event-${event.id}`,
  order: at(clock),
})
