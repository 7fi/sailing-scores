import { penaltyInput } from '../../../../../../../shared/validation/schemas'
import { addPenalty } from '../../../../../../db/queries/scoring'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await addPenalty(row.id, await readInput(event, penaltyInput))
  return { ok: true }
})
