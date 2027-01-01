import { hubMessageInput } from '../../../../../../../shared/validation/schemas'
import { channelMessage, editMessage, messagePings } from '../../../../../../db/queries/hubChannels'

/** Edit your own message. */
export default defineEventHandler(async (event) => {
  const { user, team, channel } = await channelContext(event)
  if (channel.archived) fail(409, 'This channel is archived.')
  const message = await channelMessage(channel.id, requireIdParam(event, 'messageId'))
  if (message.author?.userId !== user.id) fail(403, 'You can only edit your own messages.')
  const { body } = await readInput(event, hubMessageInput)
  // Whoever is pinged now and wasn't before sees it in the chat, but their devices stay quiet.
  const pings = await messagePings(team.id, channel.id, user.id, body)
  return announceMessage(team.id, channel.id, 'edited', editMessage(message, body, pings))
})
