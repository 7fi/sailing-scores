import { requestsToReview } from '../../../db/queries/teamRequests'

/** Requests to manage a team that the signed-in user can decide, on every team or on `?team=`. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { team } = getQuery(event)
  return requestsToReview(user.id, typeof team === 'string' ? team : undefined)
})
