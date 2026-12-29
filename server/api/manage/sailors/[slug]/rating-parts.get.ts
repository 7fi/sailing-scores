import { ratingParts } from '../../../../db/queries/rankings'

/** What a sailor's ratings are made of: their own sailing, their team, and for a crew their usual skippers. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return ratingParts(requireParam(event, 'slug'))
})
