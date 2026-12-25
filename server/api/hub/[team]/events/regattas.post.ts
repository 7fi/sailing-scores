import { hubRegattaInput } from '../../../../../shared/validation/schemas'
import { addRegatta } from '../../../../db/queries/hubEvents'

/** Put a regatta the team is going to on its calendar. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  const { regattaId } = await readInput(event, hubRegattaInput)
  const added = await addRegatta(team.id, regattaId)
  sendToHub(team.id, { type: 'events' })
  sendToHub(team.id, { type: 'channels' })
  return added
})
