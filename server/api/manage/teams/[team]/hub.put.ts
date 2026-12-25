import { hubSwitchInput } from '../../../../../shared/validation/schemas'
import { setHubEnabled } from '../../../../db/queries/hub'

/** Turn the team's hub on or off. */
export default defineEventHandler(async (event) => {
  const { user, team } = await teamContext(event)
  const { enabled } = await readInput(event, hubSwitchInput)
  await setHubEnabled(team.id, user.id, enabled)
  // Open pages fetch again, and find the hub gone if it was turned off.
  sendToHub(team.id, { type: 'channels' })
  return { enabled }
})
