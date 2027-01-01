/** What each kind of notification says. Bundling is here too: each of these takes everything of its kind there is to tell. */
import { eventDates, timeRange } from '../../shared/utils/calendar'
import { FEEDBACK_SHORT } from '../../shared/utils/feedback'
import { dateRange, entryNumber, ordinal } from '../../shared/utils/format'
import { recordText } from '../../shared/utils/teamRacing'
import type { ClaimFact, EventFact, FeedbackFact, PlaceFact, RequestFact, ResultFact } from '../db/queries/notifications'
import { REQUEST_LIMITS } from '../../shared/validation/constants'
import { oneLine, type Letter, type LetterItem } from '../email/letter'
import { clockOf, isDayBefore, type Clock } from './rules'

/** Enough to be useful; more than this belongs on the site. */
const MOST_ITEMS = 12

export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** "Ann", "Ann and Bo", "Ann, Bo and Cy", "Ann, Bo and 3 others" */
export function names(all: string[]): string {
  const shown = all.length > 3 ? [...all.slice(0, 2), `${all.length - 2} others`] : all
  return shown.length < 2 ? (shown[0] ?? '') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`
}

const theRegatta = (name: string) => (/^the /i.test(name) ? name : `the ${name}`)

function someOf<T>(all: T[], item: (x: T) => LetterItem, one: string): LetterItem[] {
  const items = all.slice(0, MOST_ITEMS).map(item)
  return all.length > MOST_ITEMS ? [...items, { title: `And ${count(all.length - MOST_ITEMS, `more ${one}`)}` }] : items
}

// ---------------------------------------------------------------- results

const place = (r: ResultFact) => (r.position ? `${ordinal(r.position)} of ${r.of}` : null)
/** "Brown 2". At a singlehanded regatta the boat is a sailor's, so its number says nothing. */
const teamName = (r: ResultFact) => [r.school, !r.singlehanded && entryNumber(r.entryName)].filter(Boolean).join(' ')
const divisionLines = (r: ResultFact) => [
  ...(r.divisions.length ? [r.divisions.map((d) => `${ordinal(d.position)} in ${d.division} division`).join(', ')] : []),
  ...(r.record ? [`${recordText(r.record)} in team races`] : []),
]

export function resultsLetter(whose: 'own' | 'followed', facts: ResultFact[], site: string): Letter {
  const regattas = [...Map.groupBy(facts, (r) => r.regattaId).values()]
  const [first] = facts as [ResultFact]
  const url = (r: ResultFact) => `${site}/${r.season}/${r.slug}`
  const at = regattas.length > 1 ? `at ${count(regattas.length, 'regatta')}` : `at ${theRegatta(first.regatta)}`
  const only = facts.length === 1 && place(first)
  const everyone = names([...new Set(facts.flatMap((r) => r.sailors))])
  const subject =
    whose === 'own' ? `Your results${only ? `: ${only}` : ''} ${at}` : only ? `${everyone}: ${only} ${at}` : `Results for ${everyone} ${at}`
  const more = whose === 'own' ? { label: 'Your profile', url: `${site}/profile` } : { label: 'Everyone you follow', url: `${site}/following` }
  return {
    subject,
    intro: [regattas.length > 1 ? `${count(regattas.length, 'regatta')} ${whose === 'own' ? 'you sailed' : 'they sailed'} are final.` : `The results of ${theRegatta(first.regatta)} are final.`],
    sections: regattas.map((entries) => ({
      heading: `${entries[0]!.regatta}, ${dateRange(entries[0]!.startDate, entries[0]!.endDate)}`,
      items: entries.map((r) =>
        whose === 'own'
          ? { title: [teamName(r), place(r)].filter(Boolean).join(': '), url: url(r), lines: divisionLines(r) }
          : { title: names(r.sailors), url: url(r), lines: [[teamName(r), place(r)].filter(Boolean).join(': '), ...divisionLines(r)] },
      ),
    })),
    button: regattas.length > 1 ? more : { label: 'Every race', url: `${url(first)}/full-scores` },
  }
}

// ---------------------------------------------------------------- team hub

/** For the team whose event it is. */
const isTomorrow = (e: EventFact, clock: Clock) => isDayBefore(e.startDate, clockOf(e.team, clock))
const eventUrl = (site: string, e: EventFact) => `${site}/hub/${e.team.slug}/events/${e.id}`

/** Events by team, since someone can be in more than one hub. `about` is a line of its own under one. */
function byTeam<E extends EventFact>(events: E[], site: string, clock: Clock, one: string, about: (e: E) => string | null = () => null): Letter['sections'] {
  const teams = [...Map.groupBy(events, (e) => e.team.slug).values()]
  return teams.map((list) => ({
    heading: teams.length > 1 ? list[0]!.team.schoolName : undefined,
    items: someOf(
      list,
      (e) => ({
        title: e.title,
        url: eventUrl(site, e),
        lines: [
          [isTomorrow(e, clock) ? `Tomorrow, ${eventDates(e)}` : eventDates(e), timeRange(e.startTime, e.endTime), e.location].filter(Boolean).join(' · '),
          ...(about(e) ? [about(e)!] : []),
        ],
      }),
      one,
    ),
  }))
}

/** The event itself for one, the team's events for several of one team's, and nothing for several teams. */
const eventsButton = (events: EventFact[], site: string, label: string): Letter['button'] =>
  events.length === 1
    ? { label, url: eventUrl(site, events[0]!) }
    : new Set(events.map((e) => e.team.slug)).size === 1
      ? { label, url: `${site}/hub/${events[0]!.team.slug}` }
      : undefined

const span = (events: EventFact[]) => dateRange(events[0]!.startDate, events.at(-1)!.startDate)

/** `nudged`: a manager sent for the answers, so these people have been asked before. */
export function practicesLetter(events: EventFact[], site: string, clock: Clock, nudged = false): Letter {
  const [first] = events as [EventFact]
  const tomorrow = events.every((e) => isTomorrow(e, clock))
  const schools = [...new Set(events.map((e) => e.team.schoolName))]
  const what = events.length === 1 ? `${first.title}, ${eventDates(first)}` : tomorrow ? count(events.length, 'practice') : `${count(events.length, 'practice')}, ${span(events)}`
  return {
    subject: `${nudged ? 'Reminder: are' : 'Are'} you going${tomorrow ? ' tomorrow' : ''}? ${what}`,
    intro: [
      nudged
        ? `${schools.length > 1 ? 'Your teams are' : `${first.team.schoolName} is`} still waiting to hear if you're going.`
        : `${schools.length > 1 ? 'Your teams want' : `${first.team.schoolName} wants`} to know if you're going.`,
    ],
    sections: byTeam(events, site, clock, 'practice'),
    button: eventsButton(events, site, events.length === 1 ? 'Answer' : 'Answer them'),
  }
}

const NOT_IN_LINEUP = "You're not in the lineup any more"

/** Places on rosters and in lineups, new, changed or taken away. */
export function rostersLetter(events: PlaceFact[], site: string, clock: Clock): Letter {
  const [first] = events as [PlaceFact]
  const at = `${first.title}, ${eventDates(first)}`
  const schools = names([...new Set(events.map((e) => e.team.schoolName))])
  const some = (what: string, whats: string) => (events.length === 1 ? what : whats)
  const out = events.some((e) => !e.listed)
  return {
    subject: some(
      first.place ? `You're in the lineup: ${first.place}, ${at}` : first.listed ? `You're on the roster: ${at}` : `${NOT_IN_LINEUP}: ${at}`,
      out
        ? `Your place has changed at ${count(events.length, 'team event')}, ${span(events)}`
        : events.every((e) => e.place)
          ? `You're in ${count(events.length, 'lineup')}, ${span(events)}`
          : `You're on the roster for ${count(events.length, 'team event')}, ${span(events)}`,
    ),
    intro: [
      out
        ? `${schools} changed the lineup${some('', 's')} of:`
        : events.every((e) => e.place)
          ? `${schools} put you in the lineup${some('', 's')} of:`
          : `${schools} put you on the roster${some('', 's')} of:`,
    ],
    sections: byTeam(events, site, clock, 'event', (e) => e.place ?? (e.listed ? null : NOT_IN_LINEUP)),
    button: eventsButton(events, site, some('Open the event', 'Open the events')),
  }
}

// ---------------------------------------------------------------- claims

/** "Jane Doe (Northeastern University, class of 2027)" */
const sailorText = ({ name, school, gradYear }: ClaimFact['sailor']) => {
  const about = [school, gradYear && `class of ${gradYear}`].filter(Boolean).join(', ')
  return about ? `${name} (${about})` : name
}

const reviewText = (n: number) =>
  n === 1
    ? 'Someone says they are a sailor on your team, and asks to link the record to their account. Approve or reject it on your profile.'
    : 'People say they are sailors on your team, and ask to link the records to their accounts. Approve or reject them on your profile.'

const outcomeText = ({ outcome, sailor }: ClaimFact) =>
  outcome === 'approved'
    ? `Your account is now linked to ${sailorText(sailor)}. Your results are on your profile, and you can correct your name and class year in your settings.`
    : `Your claim on ${sailorText(sailor)} was declined. If you think that's a mistake, talk to a manager of the team, then claim it again.`

export const asRole = { coach: 'a coach', captain: 'a captain', manager: 'a manager' }

const requestsText = (n: number) =>
  `${n === 1 ? 'Someone asks' : 'People ask'} to manage a team. If you know they should, approve it: they can then edit its roster and score its regattas. Turn it down if you can't tell.`

const requestOutcomeText = ({ outcome, team, role }: RequestFact) =>
  outcome === 'approved'
    ? `You're now ${asRole[role]} of ${team.schoolName} on the site. You can edit its roster, name who sailed, and score the regattas it hosts.`
    : `Your request to manage ${team.schoolName} was turned down. If you think that's a mistake, talk to someone who manages the team. You can ask again after ${REQUEST_LIMITS.waitDays} days.`

/** Claims on sailors and requests to manage teams: one person can have both waiting. */
export function claimsLetter(claims: ClaimFact[], site: string, requests: RequestFact[] = []): Letter {
  const mine = claims.filter((c) => c.outcome)
  const toReview = claims.filter((c) => !c.outcome)
  const answered = requests.filter((r) => r.outcome)
  const asking = requests.filter((r) => !r.outcome)
  const subjects = [
    ...mine.slice(0, 1).map((c) => `Your claim on ${c.sailor.name} was ${c.outcome === 'approved' ? 'approved' : 'declined'}`),
    ...(toReview.length ? [toReview.length === 1 ? `Sailor claim to review: ${toReview[0]!.sailor.name}` : `${count(toReview.length, 'sailor claim')} to review`] : []),
    ...answered.slice(0, 1).map((r) => `Your request to manage ${r.team.schoolName} was ${r.outcome === 'approved' ? 'approved' : 'turned down'}`),
    ...(asking.length ? [asking.length === 1 ? `Request to manage ${asking[0]!.team.schoolName}` : `${count(asking.length, 'request')} to manage teams`] : []),
  ]
  const linked = mine.some((c) => c.outcome === 'approved')
  const team = answered.find((r) => r.outcome === 'approved')?.team
  return {
    subject: subjects.join('. '),
    intro: [
      ...mine.map(outcomeText),
      ...(toReview.length ? [reviewText(toReview.length)] : []),
      ...answered.map(requestOutcomeText),
      ...(asking.length ? [requestsText(asking.length)] : []),
    ],
    sections: [
      {
        items: someOf(
          toReview,
          (c) => ({ title: sailorText(c.sailor), url: `${site}/profile/${c.sailor.slug}`, lines: [`Claimed by ${oneLine(c.by.name, 100)}, ${c.by.email}`] }),
          'claim',
        ),
      },
      {
        items: someOf(
          asking,
          (r) => ({
            title: `${oneLine(r.by.name, 100)}, as ${asRole[r.role]} of ${r.team.schoolName}`,
            url: `${site}/teams/${r.team.slug}`,
            lines: [r.by.email, ...(r.note ? [`“${oneLine(r.note, 200)}”`] : [])],
          }),
          'request',
        ),
      },
    ].filter((s) => s.items.length),
    button:
      toReview.length || asking.length
        ? { label: 'Review', url: `${site}/profile#${toReview.length ? 'claims' : 'requests'}` }
        : team
          ? { label: 'Open the team', url: `${site}/hub/${team.slug}/manage` }
          : linked
            ? { label: 'Your profile', url: `${site}/profile` }
            : undefined,
  }
}

// ---------------------------------------------------------------- messages from the contact page

/** Who a message is from, as far as we know: their account, the address to answer, or neither. */
export const sender = ({ from, email }: Pick<FeedbackFact, 'from' | 'email'>) => (from ? oneLine(from.name, 100) : (email ?? 'someone without an account'))

/** To site admins. The start of each message is enough to tell what it's about; the rest is on the site. */
export function feedbackLetter(messages: FeedbackFact[], site: string): Letter {
  const [first] = messages as [FeedbackFact]
  const one = messages.length === 1
  return {
    subject: one ? `${FEEDBACK_SHORT[first.kind]} from ${sender(first)}` : `${messages.length} messages from the contact page`,
    intro: [one ? 'Someone wrote to you from the contact page.' : 'People wrote to you from the contact page.'],
    sections: [
      {
        items: someOf(
          messages,
          (f) => ({
            title: `${FEEDBACK_SHORT[f.kind]} from ${sender(f)}`,
            lines: [`“${oneLine(f.message, 300)}”`, ...(f.from && f.email ? [f.email] : []), ...(f.page ? [`Came from ${f.page}`] : [])],
          }),
          'message',
        ),
      },
    ],
    button: { label: 'Open', url: `${site}/admin/feedback` },
  }
}
