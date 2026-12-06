import { findRegatta, fullScores, standings } from '../../../../db/queries/regattas'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  const [rows, scores] = await Promise.all([standings(regatta.id), fullScores(regatta.id)])
  return { regatta, standings: rows, ...scores }
})
