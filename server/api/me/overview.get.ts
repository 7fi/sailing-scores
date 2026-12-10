import { isSiteAdmin } from '../../db/queries/access'
import { accountOverview } from '../../db/queries/account'

/** The account page: regattas to score, sailor claims to review, and seasons for admins. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return accountOverview(user.id, await isSiteAdmin(user.id))
})
