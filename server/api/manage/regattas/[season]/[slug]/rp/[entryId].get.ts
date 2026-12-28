import { manageRp } from '../../../../../../db/queries/scoring'

/** One entry's RP with the team's roster, for managers of the entry's team. */
export default defineEventHandler(async (event) => {
  const { user, row, access } = await regattaContext(event, 'any')
  const entryId = requireIdParam(event, 'entryId')
  if (!access.rpEntryIds.includes(entryId)) fail(403, "Only this team's managers can edit its RP.")
  return manageRp(row, entryId, user.id)
})
