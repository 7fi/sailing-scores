import { hubMutedInput } from '../../../../../../shared/validation/schemas'
import { setMuted } from '../../../../../db/queries/push'

/** Whether this user's devices stay quiet about the channel. */
export default defineEventHandler(async (event) => {
  const { user, channel } = await channelContext(event)
  const { muted } = await readInput(event, hubMutedInput)
  await setMuted(channel.id, user.id, muted)
  return { muted }
})
