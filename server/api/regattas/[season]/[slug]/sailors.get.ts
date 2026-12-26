import { findRegatta, regattaRp, standings } from '../../../../db/queries/regattas'
import { teamRacing } from '../../../../db/queries/teamRacing'

export default defineEventHandler(async (event) => {
  const regatta = await findRegatta(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!regatta) notFound('Regatta')
  const [rows, rp, racing] = await Promise.all([
    standings(regatta.id),
    regattaRp(regatta.id),
    regatta.scoring === 'team' ? teamRacing(regatta.id) : null,
  ])
  return { regatta, standings: rows, rp, teamRacing: racing }
})
