import { hubPairMoveInput } from '../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../db/queries/hub'
import { moveInPairs } from '../../../../../db/queries/hubPractices'

/** Move one person into, between or out of a practice's skipper/crew pairs. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  const move = await readInput(event, hubPairMoveInput)
  const pairs = await moveInPairs(team.id, id, move, await hubPeople(team.id))
  sendToHub(team.id, { type: 'practice', eventId: id })
  return { pairs }
})
