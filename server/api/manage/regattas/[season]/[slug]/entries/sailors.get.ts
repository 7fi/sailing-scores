import { manageEntrySailors } from '../../../../../../db/queries/scoring'

/** The entries at a singlehanded regatta whose sailor this user may choose, with their teams' rosters. */
export default defineEventHandler(async (event) => {
  const { row, access } = await regattaContext(event, 'any')
  return manageEntrySailors(row, access)
})
