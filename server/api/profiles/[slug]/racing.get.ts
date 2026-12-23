import { todayIn } from '../../../../shared/utils/weekend'
import { sailorRacing } from '../../../db/queries/sailorRacing'

/**
 * A sailor's current and recent regattas, for their profile. Separate from the profile so the
 * page can refresh it while they're racing. In development `?today=yyyy-mm-dd` picks the date.
 */
export default defineEventHandler(async (event) => {
  const asked = getQuery(event).today
  const today = import.meta.dev && typeof asked === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : todayIn(useRuntimeConfig().timezone)
  const found = await sailorRacing(requireParam(event, 'slug'), today)
  if (!found) notFound('Sailor')
  return found
})
