import { previewMerge } from '../../../../db/queries/sailorMerges'

/** GET …/preview?keep=slug&merge=slug: the sailor they'd become, and what speaks against it. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { keep, merge } = getQuery(event)
  if (typeof keep !== 'string' || typeof merge !== 'string') fail(400, 'Choose two sailors.')
  return previewMerge(keep, merge)
})
