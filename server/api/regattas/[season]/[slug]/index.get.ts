import { DIVISIONS, type Division } from '../../../../../shared/scoring/types'
import { raceProgression } from '../../../../../shared/scoring/progression'
import { findRegatta, fullScores, scoredSoFar, standings } from '../../../../db/queries/regattas'
import { teamRacing } from '../../../../db/queries/teamRacing'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  if (regatta.scoring === 'team') {
    const [rows, racing] = await Promise.all([standings(regatta.id), teamRacing(regatta.id)])
    return { regatta, scored: await scoredSoFar(regatta, racing), standings: rows, teamRacing: racing }
  }
  const [rows, scores] = await Promise.all([standings(regatta.id), fullScores(regatta.id)])
  const progression = raceProgression({
    entryIds: rows.map((r) => r.entryId),
    divisions: DIVISIONS.slice(0, regatta.divisionCount) as Division[],
    ...scores,
  })
  return { regatta, scored: await scoredSoFar(regatta, scores), standings: rows, progression, teamRacing: null }
})
