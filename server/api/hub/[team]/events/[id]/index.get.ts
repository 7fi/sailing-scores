import { hubPeople } from '../../../../../db/queries/hub'
import { hubEvent } from '../../../../../db/queries/hubEvents'

export default defineEventHandler(async (event) => {
  const { user, team } = await hubContext(event)
  return hubEvent(team.id, requireIdParam(event, 'id'), user.id, await hubPeople(team.id))
})
