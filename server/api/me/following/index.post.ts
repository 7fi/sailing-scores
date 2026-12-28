import { followAll } from '../../../db/queries/profiles'
import { keptFollowsInput } from '../../../../shared/validation/schemas'

/** Follow everyone the user had followed in their browser before they logged in. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { sailors } = await readInput(event, keptFollowsInput)
  await followAll(user.id, sailors)
  return { ok: true }
})
