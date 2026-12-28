import { followedHighlights, sailorsAt } from '../../db/queries/following'
import { keptFollowsInput } from '../../../shared/validation/schemas'

/** The home page's list for someone without an account. */
export default defineEventHandler(async (event) => {
  const { sailors } = await readInput(event, keptFollowsInput)
  const { ids, now } = await sailorsAt(sailors)
  return { following: await followedHighlights(ids, requestToday(event)), now }
})
