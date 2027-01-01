import type { HubEventDetails, HubPerson } from '../../shared/types/hub'
import { calledOffNotice, changeNotice, type EventTimes } from '../notifications/notices'
import { hasStarted, type Clock } from '../notifications/rules'

const times = (e: HubEventDetails): EventTimes => ({
  title: e.title, startDate: e.startDate, endDate: e.endDate, startTime: e.startTime, endTime: e.endTime, location: e.location, regatta: !!e.regatta,
})
const onIt = (e: HubEventDetails, people: HubPerson[]) => (e.everyone ? people : e.roster).filter((p) => e.answers[p.key] !== 'not_going')

/**
 * A manager changed an event, or took it away (`after` is null): tell the devices of those who were going, right away and
 * at any hour, since it can be about tomorrow morning. Not the manager who did it, and not people only now put on it,
 * who hear of that by itself.
 */
export function announceEventChange(
  { team, user, clock }: { team: { slug: string }; user: { id: string }; clock: Clock },
  before: HubEventDetails,
  after: HubEventDetails | null,
  people: HubPerson[],
) {
  // Nobody knows about one that's still being planned, and what's over isn't news.
  if (before.planning || hasStarted(before, clock) || (after && hasStarted(after, clock))) return
  const event = { id: before.id, team: team.slug }
  const notice = after ? changeNotice(event, times(before), times(after), clock) : calledOffNotice(event, times(before), clock)
  if (!notice) return
  const still = after && new Set(onIt(after, people).map((p) => p.key))
  const told = onIt(before, people).flatMap((p) => (p.userId && p.userId !== user.id && (!still || still.has(p.key)) ? [p.userId] : []))
  pushNow(told, 'changes', notice).catch((err) => console.error('Could not tell people of a change to an event:', err))
}
