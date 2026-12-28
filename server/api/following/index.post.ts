import { followingFeed, sailorsAt } from '../../db/queries/following'
import { keptFollowsInput } from '../../../shared/validation/schemas'

/** The Following page for someone without an account. The list comes from their browser and isn't stored here. */
export default defineEventHandler(async (event) => {
  const { sailors } = await readInput(event, keptFollowsInput)
  const { ids, now } = await sailorsAt(sailors)
  return { ...(await followingFeed(ids, requestToday(event))), now }
})
