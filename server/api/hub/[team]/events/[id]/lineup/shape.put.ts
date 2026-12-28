import { hubLineupShapeInput } from '../../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../../db/queries/hub'
import { setLineupShape } from '../../../../../../db/queries/hubLineups'

/** Say how many teams, divisions or crews there are at a regatta that doesn't say so itself. */
export default defineEventHandler(async (event) => {
  const { team, clock } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  await setLineupShape(team.id, id, await readInput(event, hubLineupShapeInput), await hubPeople(team.id), clock)
  await sendToManagers(team.id, { type: 'lineup', eventId: id })
  return { ok: true }
})
