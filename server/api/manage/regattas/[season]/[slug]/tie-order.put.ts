import { tieOrderInput } from '../../../../../../shared/validation/schemas'
import { setTieOrder } from '../../../../../db/queries/teamScoring'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await setTieOrder(row.id, await readInput(event, tieOrderInput))
  return { ok: true }
})
