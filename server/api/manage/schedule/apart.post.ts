import { scheduleApartInput } from '../../../../shared/validation/schemas'
import { keepApart } from '../../../db/queries/scheduleAdmin'

/** Say two regattas are different. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { regattaIds } = await readInput(event, scheduleApartInput)
  await keepApart(...regattaIds)
  return { apart: true }
})
