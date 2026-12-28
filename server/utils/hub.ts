import type { H3Event } from 'h3'
import type { HubMessage, HubStreamEvent } from '../../shared/types/hub'
import { hubMembership, hubPeople } from '../db/queries/hub'
import type { CarRequest } from '../db/queries/hubCars'
import { channelReaders, hubChannel, openChannel } from '../db/queries/hubChannels'
import { findTeam } from '../db/queries/teams'
import { clockOf, today, type Clock } from '../notifications/rules'
import { query } from './db'

/**
 * The signed-in user and the team from /api/hub/[team], if its hub is on and they're on the team, and what time it is there.
 * Anyone else gets the same 404 whatever the reason, so nothing gives away which teams have a hub.
 */
export async function hubContext(event: H3Event) {
  const user = await requireUser(event)
  const team = await findTeam(requireParam(event, 'team'))
  const membership = team && (await hubMembership(team.id, user.id))
  if (!team || !membership) notFound('Page')
  return { user, team, manager: membership.manager, clock: teamClock(team) }
}

export async function hubManagerContext(event: H3Event) {
  const ctx = await hubContext(event)
  if (!ctx.manager) fail(403, "Only the team's managers can do that.")
  return ctx
}

/** Now, where the site is. */
export const siteClock = (): Clock => ({ now: new Date(), timeZone: useRuntimeConfig().timezone })
/** Now, where a team is: the dates and times in its hub are its local time. */
export const teamClock = ({ slug, conference }: { slug: string; conference: { abbreviation: string } | null }): Clock =>
  clockOf({ slug, conference: conference?.abbreviation ?? null }, siteClock())

/** Whose weekends this is about: the user's own, or a sailor's that a manager names with `?person=`. */
export async function weekendsContext(event: H3Event) {
  const { user, team, manager, clock } = await hubContext(event)
  const asked = getQuery(event).person
  const people = await hubPeople(team.id)
  const person = typeof asked === 'string' ? people.find((p) => p.key === asked) : people.find((p) => p.userId === user.id)
  if (person && person.userId !== user.id && !manager) fail(403, "Only the team's managers can see that.")
  if (!person?.sailorId) notFound('Sailor')
  return { team, clock, person: { ...person, sailorId: person.sailorId } }
}

/** Who wants to change the cars of the event from [id], with the team's people. */
export async function carContext(event: H3Event, { managersOnly = false } = {}): Promise<{ req: CarRequest; people: Awaited<ReturnType<typeof hubPeople>> }> {
  const { user, team, manager, clock } = await (managersOnly ? hubManagerContext(event) : hubContext(event))
  const req = { teamId: team.id, eventId: requireIdParam(event, 'id'), userId: user.id, manager, today: today(clock) }
  return { req, people: await hubPeople(team.id) }
}

/** Tell the team's managers who have the hub open, and `also` someone it's about. For what the rest of the team mayn't know. */
export async function sendToManagers(teamId: number, event: HubStreamEvent, also: string[] = []) {
  const managers = await query<{ user_id: string }>('SELECT user_id FROM team_managers WHERE team_id = ?', [teamId])
  sendToHub(teamId, event, [...managers.map((m) => m.user_id), ...also])
}

/** Tell everyone with the hub open that an event's cars changed, and answer with how they are now. */
export function carsChanged<T>({ teamId, eventId }: CarRequest, answer: T): T {
  sendToHub(teamId, { type: 'cars', eventId })
  return answer
}

/** The signed-in user and the channel from [id], which they must be able to read. The same rules as hubContext, in one query. */
export async function channelContext(event: H3Event) {
  const user = await requireUser(event)
  const open = await openChannel(requireParam(event, 'team'), requireIdParam(event, 'id'), user.id)
  if (!open) notFound('Channel')
  return { user, ...open }
}

/** hubManagerContext plus a named channel (not an event's chat) to edit, which the manager may not be in. */
export async function channelManagerContext(event: H3Event) {
  const ctx = await hubManagerContext(event)
  const channel = await hubChannel(ctx.team.id, requireIdParam(event, 'id'), ctx.user.id)
  if (channel.event) fail(409, "An event's chat follows the event.")
  return { ...ctx, channel }
}

/**
 * Finish saving a message, then show it to everyone who has the hub open and can read its channel.
 * They are looked up while it saves, so nobody waits for one and then the other.
 */
export async function announceMessage(
  teamId: number,
  channelId: number,
  change: 'new' | 'edited' | 'deleted',
  saving: Promise<HubMessage>,
): Promise<HubMessage> {
  // The message is saved whatever happens here, so failing would only make people send it twice.
  // Anyone missed gets it when their page next catches up.
  const readersAmong = (userIds: string[]) =>
    channelReaders(channelId, userIds).catch((err) => {
      console.error('Could not look up who to send a message to:', err)
      return []
    })
  const asked = hubListeners(teamId)
  const [message, readers] = await Promise.all([saving, readersAmong(asked)])
  sendToHub(teamId, { type: 'message', change, message }, readers)
  // Someone who opened the hub meanwhile may have fetched the messages just before this one was saved.
  const late = hubListeners(teamId).filter((id) => !asked.includes(id))
  if (late.length) sendToHub(teamId, { type: 'message', change, message }, await readersAmong(late))
  return message
}
