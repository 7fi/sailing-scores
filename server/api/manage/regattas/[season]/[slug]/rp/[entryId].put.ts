import { rpInput } from '../../../../../../../shared/validation/schemas'
import { saveRp } from '../../../../../../db/queries/scoring'

export default defineEventHandler(async (event) => {
  const { row, access } = await regattaContext(event, 'any')
  const entryId = requireIdParam(event, 'entryId')
  if (!access.rpEntryIds.includes(entryId)) fail(403, "Only this team's managers can edit its RP.")
  await saveRp(row.id, entryId, await readInput(event, rpInput))
  return { ok: true }
})
