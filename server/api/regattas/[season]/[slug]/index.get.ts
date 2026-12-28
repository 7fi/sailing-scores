import { DIVISIONS, type Division } from '../../../../../shared/scoring/types'
import { raceProgression } from '../../../../../shared/scoring/progression'
import { todayIn } from '../../../../../shared/utils/weekend'
import { findRegatta, fullScores, scoredSoFar, standings } from '../../../../db/queries/regattas'
import { regattaSchedule } from '../../../../db/queries/schedule'
import { teamRacing } from '../../../../db/queries/teamRacing'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  const { timezone } = useRuntimeConfig()
  // Once it's over, when to report is of no use.
  const planned = regatta.status === 'final' ? null : regattaSchedule(regatta.id, { today: todayIn(timezone), timeZone: timezone })
  if (regatta.scoring === 'team') {
    const [rows, racing, schedule] = await Promise.all([standings(regatta.id), teamRacing(regatta.id), planned])
    return { regatta, schedule, scored: await scoredSoFar(regatta, racing), standings: rows, teamRacing: racing }
  }
  const [rows, scores, schedule] = await Promise.all([standings(regatta.id), fullScores(regatta.id), planned])
  const progression = raceProgression({
    entryIds: rows.map((r) => r.entryId),
    divisions: DIVISIONS.slice(0, regatta.divisionCount) as Division[],
    ...scores,
  })
  return { regatta, schedule, scored: await scoredSoFar(regatta, scores), standings: rows, progression, teamRacing: null }
})
