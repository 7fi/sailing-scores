import { regattaOptions } from '../../../../db/queries/hubEvents'
import { today } from '../../../../notifications/rules'

/** Coming regattas a manager can put on the team's calendar. */
export default defineEventHandler(async (event) => {
  const { team, clock } = await hubManagerContext(event)
  return { regattas: await regattaOptions(team.id, today(clock)) }
})
