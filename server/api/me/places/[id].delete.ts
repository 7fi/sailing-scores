import { removeSavedPlace } from '../../../db/queries/savedPlaces'

/** Remove a saved place. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await removeSavedPlace(user.id, requireIdParam(event, 'id'))
  return { saved: false }
})
