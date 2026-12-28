import { hubLineupCopyInput } from '../../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../../db/queries/hub'
import { copyLineup } from '../../../../../../db/queries/hubLineups'

/** Use the people of an earlier regatta. */
export default defineEventHandler(async (event) => {
  const { team, clock } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  const copied = await copyLineup(team.id, id, await readInput(event, hubLineupCopyInput), await hubPeople(team.id), clock)
  await sendToManagers(team.id, { type: 'lineup', eventId: id })
  return copied
})
