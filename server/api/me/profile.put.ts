import { myProfileInput } from '../../../shared/validation/schemas'
import { ensureProfile, myProfile, updateMyProfile } from '../../db/queries/profiles'

/** Change the signed-in user's name and class year. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readInput(event, myProfileInput)
  await ensureProfile(user.id, user.name)
  await updateMyProfile(user.id, input)
  return myProfile(user.id, user.name)
})
