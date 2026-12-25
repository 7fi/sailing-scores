import { regattaNotices } from '../../../../db/queries/notices'
import { findRegatta } from '../../../../db/queries/regattas'

/** The documents the host has posted: sailing instructions, course diagrams and so on. Public. */
export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  return regattaNotices(regatta)
})
