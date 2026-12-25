import { undoSailorMerge } from '../../../../db/queries/sailorMerges'

/** Undo a merge: the merged sailor (their id before it) becomes their own record again. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return undoSailorMerge(requireIdParam(event, 'id'))
})
