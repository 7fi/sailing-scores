import { duplicateSailors } from '../../../db/queries/sailorMerges'

/** Sailor records that look like one person (admins only). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return duplicateSailors()
})
