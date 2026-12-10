import { withdrawClaim } from '../../db/queries/account'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await withdrawClaim(user.id)
  return { ok: true }
})
