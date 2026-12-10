import { listSavedPlaces } from '../../../db/queries/savedPlaces'

/** The signed-in user's saved places, newest first. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return listSavedPlaces(user.id)
})
