import { DIVISIONS, type Division } from '../../../../../shared/scoring/types'
import { raceProgression } from '../../../../../shared/scoring/progression'
import { findRegatta, fullScores, standings } from '../../../../db/queries/regattas'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  const [rows, scores] = await Promise.all([standings(regatta.id), fullScores(regatta.id)])
  const progression = raceProgression({
    entryIds: rows.map((r) => r.entryId),
    divisions: DIVISIONS.slice(0, regatta.divisionCount) as Division[],
    ...scores,
  })
  return { regatta, standings: rows, progression }
})
