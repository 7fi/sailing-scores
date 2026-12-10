import { setSiteAdmin } from '../../../../db/queries/admin'

/** Make an account a site admin. */
export default defineEventHandler(async (event) => {
  const actor = await requireAdmin(event)
  await setSiteAdmin(actor.id, requireParam(event, 'id'), true)
  return { admin: true }
})
