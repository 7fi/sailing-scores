import { clearAttendance } from '../../../../../db/queries/hubAttendance'

/** Forget who came to a practice, so that it's unknown again. `?version=` is the one the manager was looking at. */
export default defineEventHandler(async (event) => {
  const { user, team, clock } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  await clearAttendance(team.id, id, user.id, Number(getQuery(event).version), clock)
  sendToHub(team.id, { type: 'practice', eventId: id })
  return { ok: true }
})
