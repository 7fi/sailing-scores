import { findSailor, sailorResults } from '../../db/queries/sailors'

export default defineEventHandler(async (event) => {
  const sailor = await findSailor(requireParam(event, 'sailor'))
  if (!sailor) notFound('Sailor')
  const { id, ...profile } = sailor
  return { sailor: profile, results: await sailorResults(id) }
})
