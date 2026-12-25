import { mergeInput } from '../../../../../shared/validation/schemas'
import { mergePairs } from '../../../../db/queries/sailorMerges'

/** Merge sailors. Answers with the ones merged and why any weren't. */
export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const { merges } = await readInput(event, mergeInput)
  return mergePairs(admin.id, merges)
})
