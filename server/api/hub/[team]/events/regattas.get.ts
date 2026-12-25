import { todayIn } from '../../../../../shared/utils/weekend'
import { regattaOptions } from '../../../../db/queries/hubEvents'

/** Coming regattas a manager can put on the team's calendar. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  return { regattas: await regattaOptions(team.id, todayIn(useRuntimeConfig().timezone)) }
})
