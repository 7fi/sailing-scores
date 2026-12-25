import { distinctInput } from '../../../../shared/validation/schemas'
import { setDistinct } from '../../../db/queries/sailorMerges'

/** Mark sailors as different people, or take that back. */
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const { sailorIds, distinct } = await readInput(event, distinctInput)
  await setDistinct(admin.id, sailorIds, distinct)
  return { distinct }
})
