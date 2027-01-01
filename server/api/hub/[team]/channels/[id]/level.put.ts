import { hubLevelInput } from '../../../../../../shared/validation/schemas'
import { setLevel } from '../../../../../db/queries/push'

/** What this user's devices say about the channel: everything, only pings, or nothing. */
export default defineEventHandler(async (event) => {
  const { user, channel } = await channelContext(event)
  const { level } = await readInput(event, hubLevelInput)
  await setLevel(channel.id, user.id, level)
  return { level }
})
