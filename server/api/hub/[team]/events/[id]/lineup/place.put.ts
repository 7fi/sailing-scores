import { hubLineupMoveInput } from '../../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../../db/queries/hub'
import { moveInLineup } from '../../../../../../db/queries/hubLineups'

/** Put one person in a seat or among the reserves, or take them out. */
export default defineEventHandler(async (event) => {
  const { team, clock } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  const lineup = await moveInLineup(team.id, id, await readInput(event, hubLineupMoveInput), await hubPeople(team.id), clock)
  await sendToManagers(team.id, { type: 'lineup', eventId: id })
  return lineup
})
