import { hubMessageInput } from '../../../../../../../shared/validation/schemas'
import { addMessage, messagePings } from '../../../../../../db/queries/hubChannels'

export default defineEventHandler(async (event) => {
  const { user, userSlug, team, channel } = await channelContext(event)
  if (channel.archived) fail(409, 'This channel is archived.')
  const { body } = await readInput(event, hubMessageInput)
  const author = { userId: user.id, name: user.name, slug: userSlug }
  const pings = await messagePings(team.id, channel.id, user.id, body)
  const message = await announceMessage(team.id, channel.id, 'new', addMessage(channel.id, author, body, pings))
  pushMessage(team, channel, message).catch((err) => console.error('Could not notify people of a message:', err))
  return message
})
