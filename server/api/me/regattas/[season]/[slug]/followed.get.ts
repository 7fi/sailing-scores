import { followedBoats, followedBy } from '../../../../../db/queries/following'
import { findRegatta } from '../../../../../db/queries/regattas'

/** The boats at a regatta with sailors the signed-in user follows, to highlight. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  return { boats: await followedBoats(await followedBy(user.id), regatta.id) }
})
