import { listFeedback } from '../../../db/queries/feedback'

/** Messages from the contact page that are waiting, or with `?done=1` those that are done (admins only). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return listFeedback(getQuery(event).done === '1')
})
