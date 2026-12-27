import { sailorRankings } from '../../../db/queries/rankings'

/** Where a sailor is ranked, what their rating is made of, and every ranking they've been in. */
export default defineEventHandler(async (event) => {
  const found = await sailorRankings(requireParam(event, 'slug'))
  if (!found) notFound('Sailor')
  return found
})
