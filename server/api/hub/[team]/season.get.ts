import { hubPeople } from '../../../db/queries/hub'
import { hubSeason } from '../../../db/queries/hubSeason'

/** The season's regattas by weekend, for planning. `?season=s27` picks another one. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  const { season } = getQuery(event)
  return hubSeason(team, await hubPeople(team.id), requestToday(event), typeof season === 'string' ? season : null)
})
