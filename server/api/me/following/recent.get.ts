import { followedBy, followedRecent } from '../../../db/queries/following'

/** More of the Following page's recent regattas: `?skip=` is the `next` of the page before. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return followedRecent(await followedBy(user.id), requestToday(event), requestSkip(event))
})
