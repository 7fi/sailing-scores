import { findRegatta, fullScores, regattaRp, scoredSoFar, standings } from '../../../../db/queries/regattas'
import { teamRacing } from '../../../../db/queries/teamRacing'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  if (regatta.scoring === 'team') {
    const [rows, racing, rp] = await Promise.all([standings(regatta.id), teamRacing(regatta.id), regattaRp(regatta.id)])
    return { regatta, scored: await scoredSoFar(regatta, racing), standings: rows, teamRacing: racing, rp }
  }
  // RP rides along so hovering a score can show who sailed it.
  const [rows, scores, rp] = await Promise.all([standings(regatta.id), fullScores(regatta.id), regattaRp(regatta.id)])
  return { regatta, scored: await scoredSoFar(regatta, scores), standings: rows, ...scores, rp, teamRacing: null }
})
