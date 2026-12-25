import type { MyBoat } from '../../../../../../shared/types/api'
import { findRegatta } from '../../../../../db/queries/regattas'
import { sailorBoats } from '../../../../../db/queries/rotations'

/** The signed-in sailor's boats at a regatta, for "Your next boat" on the Rotation page. Empty if they aren't a sailor. */
export default defineEventHandler(async (event): Promise<MyBoat[]> => {
  const user = await requireUser(event)
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  return sailorBoats(regatta.id, regatta.startDate, user.id)
})
