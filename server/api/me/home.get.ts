import { homeFeed } from '../../db/queries/profiles'

/** The signed-in part of the home page: your sailing, people you follow, regattas you score. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return homeFeed(user.id, requestToday(event))
})
