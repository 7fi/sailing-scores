import { hubEventInput, hubRegattaEventInput } from '../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../db/queries/hub'
import { eventRegatta, updateEvent } from '../../../../../db/queries/hubEvents'

/** Change an event and its roster. A regatta's name and dates come from the regatta. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  const regatta = await eventRegatta(team.id, id)
  const input = regatta ? await readInput(event, hubRegattaEventInput) : await readInput(event, hubEventInput)
  await updateEvent(id, input, await hubPeople(team.id))
  // The roster decides who can read the event's chat.
  sendToHub(team.id, { type: 'events' })
  sendToHub(team.id, { type: 'channels' })
  return { ok: true }
})
