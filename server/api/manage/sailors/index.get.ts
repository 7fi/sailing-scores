import { findSailorRecords } from '../../../db/queries/sailorMerges'

/** GET /api/manage/sailors?q=: sailors by name (or one by its slug), for choosing two to merge (admins only). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const q = getQuery(event).q
  return findSailorRecords(typeof q === 'string' ? q.slice(0, 100) : '')
})
