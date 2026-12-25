import { eventRegatta, removeEvent } from '../../../../../db/queries/hubEvents'

/** Delete an event and its chat, or take a regatta off the team's calendar. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  await removeEvent(id, !!(await eventRegatta(team.id, id)))
  sendToHub(team.id, { type: 'events' })
  return { ok: true }
})
