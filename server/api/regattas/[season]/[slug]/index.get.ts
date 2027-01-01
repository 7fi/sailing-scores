import { DIVISIONS, type Division } from '../../../../../shared/scoring/types'
import { raceProgression } from '../../../../../shared/scoring/progression'
import { todayIn } from '../../../../../shared/utils/weekend'
import { expectedFinish } from '../../../../db/queries/expectedFinish'
import { fullScores, scoredSoFar, seasonIdOf, standings } from '../../../../db/queries/regattas'
import { regattaSchedule } from '../../../../db/queries/schedule'
import { teamRacing } from '../../../../db/queries/teamRacing'

export default defineEventHandler(async (event) => {
  const regatta = await regattaPage(event)
  const { timezone } = useRuntimeConfig()
  const today = todayIn(timezone)
  // Once it's over, when to report is of no use.
  const planned = regatta.status === 'final' ? null : regattaSchedule(regatta.id, { today, timeZone: timezone })
  // Only until it starts: after that there are scores.
  const likely = regatta.status === 'scheduled' ? expectedFinish(regatta, today) : null
  const strong = seasonIdOf(regatta.id).then(seasonStrengths).then((all) => all.find((s) => s.regattaId === regatta.id) ?? null)
  if (regatta.scoring === 'team') {
    const [rows, racing, schedule, strength, expected] = await Promise.all([standings(regatta.id), teamRacing(regatta.id), planned, strong, likely])
    return { regatta, schedule, strength, expected, scored: await scoredSoFar(regatta, racing), standings: rows, teamRacing: racing }
  }
  const [rows, scores, schedule, strength, expected] = await Promise.all([standings(regatta.id), fullScores(regatta.id), planned, strong, likely])
  const progression = raceProgression({
    entryIds: rows.map((r) => r.entryId),
    divisions: DIVISIONS.slice(0, regatta.divisionCount) as Division[],
    ...scores,
  })
  return { regatta, schedule, strength, expected, scored: await scoredSoFar(regatta, scores), standings: rows, progression, teamRacing: null }
})
