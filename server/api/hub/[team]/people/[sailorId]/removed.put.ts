import { hubRemovedInput } from '../../../../../../shared/validation/schemas'
import { setSailorRemoved } from '../../../../../db/queries/hub'

/** Shut a sailor out of the hub, or let them back in. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  const { removed } = await readInput(event, hubRemovedInput)
  await setSailorRemoved(team.id, requireIdParam(event, 'sailorId'), removed)
  sendToHub(team.id, { type: 'channels' })
  return { ok: true }
})
