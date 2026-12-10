import { unfollow } from '../../../db/queries/profiles'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await unfollow(user.id, requireParam(event, 'slug'))
  return { following: false }
})
