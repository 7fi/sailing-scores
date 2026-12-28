import { hubLineupPublishInput } from '../../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../../db/queries/hub'
import { publishLineup } from '../../../../../../db/queries/hubLineupPublish'

/** Show the lineup to the team, and put its people on the regatta's roster. */
export default defineEventHandler(async (event) => {
  const { user, team, clock } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  const { version } = await readInput(event, hubLineupPublishInput)
  await publishLineup(team.id, id, version, user.id, await hubPeople(team.id), clock)
  sendToHub(team.id, { type: 'events' })
  await sendToManagers(team.id, { type: 'lineup', eventId: id })
  return { ok: true }
})
