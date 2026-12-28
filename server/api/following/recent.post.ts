import { followedRecent, sailorsAt } from '../../db/queries/following'
import { keptFollowsInput } from '../../../shared/validation/schemas'

/** More of that page's recent regattas: `?skip=` is the `next` of the page before. */
export default defineEventHandler(async (event) => {
  const { sailors } = await readInput(event, keptFollowsInput)
  const { ids } = await sailorsAt(sailors)
  return followedRecent(ids, requestToday(event), requestSkip(event))
})
