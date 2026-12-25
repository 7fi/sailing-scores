import { hubChannelInput } from '../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../db/queries/hub'
import { updateChannel } from '../../../../../db/queries/hubChannels'

/** Rename a channel or change who is in it. */
export default defineEventHandler(async (event) => {
  const { team, channel } = await channelManagerContext(event)
  const input = await readInput(event, hubChannelInput)
  await updateChannel(team.id, channel.id, input, await hubPeople(team.id))
  sendToHub(team.id, { type: 'channels' })
  return { ok: true }
})
