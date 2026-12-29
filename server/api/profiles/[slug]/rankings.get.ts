import { sailorRankings } from '../../../db/queries/rankings'

/** Where a sailor is ranked, and every ranking they've been in. */
export default defineEventHandler(async (event) => {
  const found = await sailorRankings(requireParam(event, 'slug'))
  if (!found) notFound('Sailor')
  return found
})
