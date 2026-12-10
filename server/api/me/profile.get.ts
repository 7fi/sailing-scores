import { myProfile } from '../../db/queries/profiles'

/** The signed-in user's own details, including their email. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return myProfile(user.id, user.name)
})
