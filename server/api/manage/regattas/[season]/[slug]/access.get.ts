import { regattaAccess } from '../../../../../db/queries/access'
import { hasManagePages, regattaBySlug } from '../../../../../db/queries/manageRegattas'

/** Whether the signed-in user can open this regatta's manage pages (for the Manage tab). */
export default defineEventHandler(async (event) => {
  const user = await getSessionUser(event)
  if (!user) return { manage: false }
  const row = await regattaBySlug(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!hasManagePages(row)) return { manage: false }
  const access = await regattaAccess(user.id, row.id)
  return { manage: access.score || access.rpEntryIds.length > 0 }
})
