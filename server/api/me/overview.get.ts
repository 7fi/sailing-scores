import { isSiteAdmin } from '../../db/queries/access'
import { accountOverview } from '../../db/queries/account'

/** For /profile: regattas to score and sailor claims to review. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return accountOverview(user.id, await isSiteAdmin(user.id))
})
