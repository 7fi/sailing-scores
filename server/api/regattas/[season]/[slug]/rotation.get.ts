import { findRegatta } from '../../../../db/queries/regattas'
import { regattaRotation } from '../../../../db/queries/rotations'

/** Which boat each team sails in each race. Public, like the scores. */
export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  return regattaRotation(regatta)
})
