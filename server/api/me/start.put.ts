import { startInput } from '../../../shared/validation/schemas'
import { setStartedAs } from '../../db/queries/profiles'

/** What the signed-in user says they're here for, or that they skipped the question. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { as } = await readInput(event, startInput)
  await setStartedAs(user.id, user.name, as)
  return { ok: true }
})
