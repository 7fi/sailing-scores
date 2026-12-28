import { hubPublishInput } from '../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../db/queries/hub'
import { publishRegatta } from '../../../../../db/queries/hubPublish'

/** Show the team what's planned for a regatta, with its lineup, and put the lineup's people on its roster. */
export default defineEventHandler(async (event) => {
  const { user, team, clock } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  const { version } = await readInput(event, hubPublishInput)
  await publishRegatta(team.id, id, version, user.id, await hubPeople(team.id), clock)
  sendToHub(team.id, { type: 'events' })
  await sendToManagers(team.id, { type: 'lineup', eventId: id })
  return { ok: true }
})
