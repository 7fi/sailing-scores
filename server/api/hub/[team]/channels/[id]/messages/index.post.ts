import { hubMessageInput } from '../../../../../../../shared/validation/schemas'
import { addMessage } from '../../../../../../db/queries/hubChannels'

export default defineEventHandler(async (event) => {
  const { user, userSlug, team, channel } = await channelContext(event)
  if (channel.archived) fail(409, 'This channel is archived.')
  const { body } = await readInput(event, hubMessageInput)
  const author = { userId: user.id, name: user.name, slug: userSlug }
  return announceMessage(team.id, channel.id, 'new', addMessage(channel.id, author, body))
})
