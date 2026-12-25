import { followedRecent } from '../../../db/queries/following'

/** More of the Following page's recent regattas: `?skip=` is the `next` of the page before. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const skip = Number(getQuery(event).skip)
  return followedRecent(user.id, requestToday(event), Number.isSafeInteger(skip) && skip > 0 ? skip : 0)
})
