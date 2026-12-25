import { follow } from '../../../db/queries/profiles'

/** Follow the sailor at /profile/{slug}. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await follow(user.id, requireParam(event, 'slug'))
  return { following: true }
})
