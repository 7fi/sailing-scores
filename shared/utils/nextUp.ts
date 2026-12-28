/** Picks what's next for someone, for the top of the home page. */
import type { Me, NextRegatta, StartedAs } from '../types/api'
import type { HubEvent } from '../types/hub'
import { weekOf } from './weekend'

/** A practice is the next one until it ends, or until it begins if nobody said when it ends. `now` is where the team is. */
export const isAhead = (e: Pick<HubEvent, 'endDate' | 'startTime' | 'endTime'>, now: { date: string; time: string }) =>
  e.endDate > now.date || (e.endDate === now.date && (e.endTime ?? e.startTime ?? '24:00') > now.time)

/**
 * The next of the regattas someone may be going to, given soonest first. A team can have several on one weekend: one they're
 * known to be in comes before the others, and `more` says how many are left, which for them is only others they're in.
 */
export function pickNext<T extends Pick<NextRegatta, 'part'> & { regatta: { startDate: string } }>(coming: T[], everyOne = false): (T & { more: number }) | null {
  if (!coming.length) return null
  const { end } = weekOf(coming[0]!.regatta.startDate)
  const weekend = coming.filter((c) => c.regatta.startDate <= end)
  const theirs = weekend.filter((c) => c.part === 'lineup' || c.part === 'roster')
  const left = theirs.length && !everyOne ? theirs : weekend
  return { ...(theirs[0] ?? weekend[0]!), more: left.length - 1 }
}

/** What someone who has just registered still has to do for this page to have something of theirs, if anything. */
export function startHint(me: Pick<Me, 'isAdmin' | 'sailor' | 'claim' | 'teams' | 'asked' | 'following'>, startedAs: StartedAs | null): 'ask' | 'sailor' | 'coach' | null {
  if (me.sailor || me.claim || me.teams.length || me.asked.length) return null
  if (startedAs === 'sailor' || startedAs === 'coach') return startedAs
  return !startedAs && !me.following.length && !me.isAdmin ? 'ask' : null
}
