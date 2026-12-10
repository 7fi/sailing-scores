import { emailInput } from '../../../../../../../shared/validation/schemas'
import { addScorer } from '../../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  const { email } = await readInput(event, emailInput)
  await addScorer(row.id, email)
  return { ok: true }
})
