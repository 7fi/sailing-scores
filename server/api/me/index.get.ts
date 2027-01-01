import type { Me } from '../../../shared/types/api'
import { accountSummary } from '../../db/queries/account'

/** The signed-in user and what they manage. Never cached (see nuxt.config.ts). */
export default defineEventHandler(async (event): Promise<Me> => {
  const user = await getSessionUser(event)
  if (!user) return { user: null, isAdmin: false, teams: [], sailor: null, claim: null, hubs: [], following: [], claimsWaiting: [], asked: [], requestsWaiting: [], feedbackWaiting: 0, canEmail: canEmail(), pushKey: null }
  return { ...(await accountSummary(user)), canEmail: canEmail(), pushKey: pushKey() }
})
