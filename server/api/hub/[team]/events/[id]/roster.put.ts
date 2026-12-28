import { hubRosterInput } from '../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../db/queries/hub'
import { eventRegatta, setOnRoster } from '../../../../../db/queries/hubEvents'

/** Put one person on a regatta's roster, or take them off. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  if (!(await eventRegatta(team.id, id))) notFound('Regatta')
  await setOnRoster(id, await readInput(event, hubRosterInput), await hubPeople(team.id))
  sendToHub(team.id, { type: 'events' })
  return { ok: true }
})
