import { hubPeople } from '../../../../../../db/queries/hub'
import { lineupDraft } from '../../../../../../db/queries/hubLineups'

/** A regatta's lineup as the managers are making it. What the team sees comes with the event. */
export default defineEventHandler(async (event) => {
  const { team, clock } = await hubManagerContext(event)
  return lineupDraft(team.id, requireIdParam(event, 'id'), await hubPeople(team.id), clock)
})
