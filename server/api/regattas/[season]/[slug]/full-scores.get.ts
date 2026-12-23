import { findRegatta, fullScores, regattaRp, standings } from '../../../../db/queries/regattas'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  // RP rides along so hovering a score can show who sailed it.
  const [rows, scores, rp] = await Promise.all([standings(regatta.id), fullScores(regatta.id), regattaRp(regatta.id)])
  return { regatta, standings: rows, ...scores, rp }
})
