import { channelMessage, deleteMessage } from '../../../../../../db/queries/hubChannels'

/** Delete your own message, or anyone's as a manager (in an archived channel too). */
export default defineEventHandler(async (event) => {
  const { user, team, manager, channel } = await channelContext(event)
  const message = await channelMessage(channel.id, requireIdParam(event, 'messageId'))
  if (message.author?.userId !== user.id && !manager) fail(403, 'You can only delete your own messages.')
  return announceMessage(team.id, channel.id, 'deleted', deleteMessage(message))
})
