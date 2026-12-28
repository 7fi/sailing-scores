import { followedBoats, sailorsAt } from '../../../../db/queries/following'
import { findRegatta } from '../../../../db/queries/regattas'
import { keptFollowsInput } from '../../../../../shared/validation/schemas'

/** Which boats at a regatta to highlight for someone without an account. */
export default defineEventHandler(async (event) => {
  const { sailors } = await readInput(event, keptFollowsInput)
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  const { ids, now } = await sailorsAt(sailors)
  return { boats: await followedBoats(ids, regatta.id), now }
})
