import { manageOptions } from '../../db/queries/manageRegattas'

/** Venues, boat classes and teams for the regatta form. */
export default defineEventHandler(async (event) => {
  await requireUser(event)
  return manageOptions()
})
