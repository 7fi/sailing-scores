import { hubPeople } from '../../../../../db/queries/hub'
import { hubEvent, removeEvent } from '../../../../../db/queries/hubEvents'

/** Delete an event and its chat, or take a regatta off the team's calendar, and tell those who were going. */
export default defineEventHandler(async (event) => {
  const ctx = await hubManagerContext(event)
  const { team, user, clock } = ctx
  const people = await hubPeople(team.id)
  const before = await hubEvent(team.id, requireIdParam(event, 'id'), { userId: user.id, manager: true, clock }, people)
  await removeEvent(before.id, !!before.regatta)
  sendToHub(team.id, { type: 'events' })
  announceEventChange(ctx, before, null, people)
  return { ok: true }
})
