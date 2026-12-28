import { isSiteAdmin } from '../../../db/queries/access'
import { claimsToReview } from '../../../db/queries/account'

/** Sailor claims the signed-in user can decide, on every team they manage or on `?team=`. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { team } = getQuery(event)
  return claimsToReview(user.id, await isSiteAdmin(user.id), typeof team === 'string' ? team : undefined)
})
