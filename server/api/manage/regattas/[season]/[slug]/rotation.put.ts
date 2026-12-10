import { rotationInput } from '../../../../../../shared/validation/schemas'
import { saveRotation } from '../../../../../db/queries/rotations'

/** Replace the rotation: style, races per set and every team's first sail in each division. */
export default defineEventHandler(async (event) => {
  const { row, user } = await regattaContext(event)
  await saveRotation(row.id, await readInput(event, rotationInput), user.id)
  return { ok: true }
})
