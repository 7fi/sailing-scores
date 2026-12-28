import { hubPeople } from '../../../../../db/queries/hub'
import { hubEvent } from '../../../../../db/queries/hubEvents'

export default defineEventHandler(async (event) => {
  const { user, team, manager } = await hubContext(event)
  return hubEvent(team.id, requireIdParam(event, 'id'), { userId: user.id, manager, clock: hubClock() }, await hubPeople(team.id))
})
