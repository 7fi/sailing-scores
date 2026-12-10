import { listUsers } from '../../../db/queries/admin'

/** GET /api/manage/users?q=: accounts and their roles (admins only). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const q = getQuery(event).q
  return listUsers(typeof q === 'string' ? q.trim().slice(0, 100) : '')
})
