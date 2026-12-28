import { todayIn } from '../../../../shared/utils/weekend'
import { scheduleJoinInput } from '../../../../shared/validation/schemas'
import { joinScheduled } from '../../../db/queries/scheduleAdmin'

/** Make one regatta of two: `gone` goes into `keep`. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { keep, gone } = await readInput(event, scheduleJoinInput)
  await joinScheduled(keep, gone, todayIn(useRuntimeConfig().timezone))
  return { id: keep }
})
