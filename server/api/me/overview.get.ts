import { isSiteAdmin } from '../../db/queries/access'
import { accountOverview } from '../../db/queries/account'

/** For /profile: regattas to score in one season (`?season=f26`, default the latest they score in) and sailor claims to review. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { season } = getQuery(event)
  const slug = typeof season === 'string' && /^[fs]\d{2}$/.test(season) ? season : undefined
  return accountOverview(user.id, await isSiteAdmin(user.id), slug)
})
