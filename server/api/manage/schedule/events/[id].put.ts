import { todayIn } from '../../../../../shared/utils/weekend'
import { schedulePlaceInput } from '../../../../../shared/validation/schemas'
import { placeEvent } from '../../../../db/queries/scheduleAdmin'

/** Say which regatta an event on a sheet is, or that it's one of its own. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { regattaId } = await readInput(event, schedulePlaceInput)
  return { regattaId: await placeEvent(requireIdParam(event, 'id'), regattaId, todayIn(useRuntimeConfig().timezone)) }
})
