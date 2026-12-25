import { hubChannelInput } from '../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../db/queries/hub'
import { createChannel } from '../../../../db/queries/hubChannels'

export default defineEventHandler(async (event) => {
  const { user, team } = await hubManagerContext(event)
  const input = await readInput(event, hubChannelInput)
  const created = await createChannel(team.id, user.id, input, await hubPeople(team.id))
  sendToHub(team.id, { type: 'channels' })
  return created
})
