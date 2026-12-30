import type { RegattaStatsPage } from '../../../../../shared/types/api'
import { regattaStats } from '../../../../../shared/utils/regattaStats'
import { editionResults } from '../../../../db/queries/history'
import { fullScores, standings } from '../../../../db/queries/regattas'
import { ratingsBefore } from '../../../../db/queries/regattaStats'
import { teamRacing } from '../../../../db/queries/teamRacing'

/** What stood out at a championship or the ACCs. */
export default defineEventHandler(async (event): Promise<RegattaStatsPage> => {
  const regatta = await regattaPage(event)
  if (!regatta.pages?.stats) notFound('Stats')
  const team = regatta.scoring === 'team'
  const [rows, scores, racing, ratings, others] = await Promise.all([
    standings(regatta.id),
    team ? null : fullScores(regatta.id),
    team ? teamRacing(regatta.id) : null,
    ratingsBefore(regatta),
    otherYears(regatta.id).then(editionResults),
  ])
  return { regatta, ...regattaStats({ regatta, standings: rows, scores, racing, ratings, earlier: others.filter((e) => e.startDate < regatta.startDate) }) }
})
