import { hubNewEventInput } from '../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../db/queries/hub'
import { createEvents } from '../../../../db/queries/hubEvents'

export default defineEventHandler(async (event) => {
  const { user, team } = await hubManagerContext(event)
  const input = await readInput(event, hubNewEventInput)
  const created = await createEvents(team.id, user.id, input, await hubPeople(team.id))
  sendToHub(team.id, { type: 'events' })
  return created
})
