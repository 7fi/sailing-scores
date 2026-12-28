import { hubAttendanceInput } from '../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../db/queries/hub'
import { saveAttendance } from '../../../../../db/queries/hubAttendance'

/** Save who came to a practice. */
export default defineEventHandler(async (event) => {
  const { user, team, clock } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  await saveAttendance(team.id, id, user.id, await readInput(event, hubAttendanceInput), await hubPeople(team.id), clock)
  sendToHub(team.id, { type: 'practice', eventId: id })
  return { ok: true }
})
