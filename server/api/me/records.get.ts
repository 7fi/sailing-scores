import { searchRecords, suggestedRecords } from '../../db/queries/ownRecords'

/** Sailors' records that could be the signed-in user's, by their name, or by what they type (`?q=`). Only ones that aren't linked to an account. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { q } = getQuery(event)
  return typeof q === 'string' && q.trim() ? searchRecords(q.slice(0, 100)) : suggestedRecords(user.name, requestToday(event))
})
