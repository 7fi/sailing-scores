import { entrySailorInput } from '../../../../../../../../shared/validation/schemas'
import { mayNameSailor, setEntrySailor } from '../../../../../../../db/queries/scoring'

export default defineEventHandler(async (event) => {
  const { row, access } = await regattaContext(event, 'any')
  const entryId = requireIdParam(event, 'entryId')
  if (!mayNameSailor(access, entryId)) fail(403, "Only this team's managers and the regatta's scorers can choose its sailor.")
  const { sailorId } = await readInput(event, entrySailorInput)
  await setEntrySailor(row.id, entryId, sailorId)
  return { ok: true }
})
