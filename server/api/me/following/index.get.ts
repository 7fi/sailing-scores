import { followedBy, followingFeed } from '../../../db/queries/following'

/** The Following page: the sailors you follow, where they're racing and their latest regattas. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return followingFeed(await followedBy(user.id), requestToday(event))
})
