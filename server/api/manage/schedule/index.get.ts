import { todayIn } from '../../../../shared/utils/weekend'
import { adminSchedule } from '../../../db/queries/scheduleAdmin'

/** The last reading of the season's schedule, and what it wasn't sure of. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { timezone } = useRuntimeConfig()
  return adminSchedule(todayIn(timezone), timezone)
})
