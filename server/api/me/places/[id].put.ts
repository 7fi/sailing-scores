import { savedPlaceInput } from '../../../../shared/validation/schemas'
import { savePlace } from '../../../db/queries/savedPlaces'

/** Save the place /details/{id} shows. The body is the place as Open-Meteo describes it. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const id = requireIdParam(event, 'id')
  const input = await readInput(event, savedPlaceInput)
  await savePlace(user.id, id, input)
  return { saved: true }
})
