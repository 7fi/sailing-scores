import { regattaInput } from '../../../../../../shared/validation/schemas'
import { updateRegatta } from '../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await updateRegatta(row.id, await readInput(event, regattaInput))
  return { ok: true }
})
