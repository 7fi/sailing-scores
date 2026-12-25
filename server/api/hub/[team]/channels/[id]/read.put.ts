import { hubReadInput } from '../../../../../../shared/validation/schemas'
import { markRead } from '../../../../../db/queries/hubChannels'

/** This user has read the channel up to a message. */
export default defineEventHandler(async (event) => {
  const { user, channel } = await channelContext(event)
  const { messageId } = await readInput(event, hubReadInput)
  await markRead(channel.id, user.id, messageId)
  return { ok: true }
})
