import { findRegatta, standings } from '../../../../db/queries/regattas'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  return { regatta, standings: await standings(regatta.id) }
})
