import { hubMessageInput } from '../../../../../../../shared/validation/schemas'
import { channelMessage, editMessage } from '../../../../../../db/queries/hubChannels'

/** Edit your own message. */
export default defineEventHandler(async (event) => {
  const { user, team, channel } = await channelContext(event)
  if (channel.archived) fail(409, 'This channel is archived.')
  const message = await channelMessage(channel.id, requireIdParam(event, 'messageId'))
  if (message.author?.userId !== user.id) fail(403, 'You can only edit your own messages.')
  const { body } = await readInput(event, hubMessageInput)
  return announceMessage(team.id, channel.id, 'edited', editMessage(message, body))
})
