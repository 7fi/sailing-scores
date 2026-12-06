import { findRegatta, regattaRp, standings } from '../../../../db/queries/regattas'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  const [rows, rp] = await Promise.all([standings(regatta.id), regattaRp(regatta.id)])
  return { regatta, standings: rows, rp }
})
