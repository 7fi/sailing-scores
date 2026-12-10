import { setSiteAdmin } from '../../../../db/queries/admin'

/** Remove an account's site admin role (not your own). */
export default defineEventHandler(async (event) => {
  const actor = await requireAdmin(event)
  await setSiteAdmin(actor.id, requireParam(event, 'id'), false)
  return { admin: false }
})
