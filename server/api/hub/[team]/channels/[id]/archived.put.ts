import { hubArchiveInput } from '../../../../../../shared/validation/schemas'
import { setArchived } from '../../../../../db/queries/hubChannels'

/** Archive a channel (it stays readable) or bring it back. */
export default defineEventHandler(async (event) => {
  const { team, channel } = await channelManagerContext(event)
  const { archived } = await readInput(event, hubArchiveInput)
  await setArchived(team.id, channel, archived)
  sendToHub(team.id, { type: 'channels' })
  return { ok: true }
})
