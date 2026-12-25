import { sailorRacing } from '../../../db/queries/sailorRacing'

/**
 * A sailor's current and recent regattas, for their profile. Separate from the profile so the
 * page can refresh it while they're racing. In development `?today=yyyy-mm-dd` picks the date.
 */
export default defineEventHandler(async (event) => {
  const found = await sailorRacing(requireParam(event, 'slug'), requestToday(event))
  if (!found) notFound('Sailor')
  return found
})
