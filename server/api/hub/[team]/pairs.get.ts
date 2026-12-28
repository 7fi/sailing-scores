import { todayIn } from '../../../../shared/utils/weekend'
import { hubPairStats } from '../../../db/queries/hubPairStats'

/** Which skippers and crews do best together. Only for the team's managers. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  return hubPairStats(team.id, todayIn(useRuntimeConfig().timezone))
})
