import { isIsoDate } from '../../../../shared/utils/calendar'
import { hubPeople } from '../../../db/queries/hub'
import { teamAttendance } from '../../../db/queries/hubAttendance'
import { currentSeason, findSeason } from '../../../db/queries/seasons'

/**
 * Who came to the team's practices in a season (`?season=`, the current one by default) or between two dates (`?from=`
 * and `?to=`). Managers get everyone; a sailor gets only what was put down for them.
 */
export default defineEventHandler(async (event) => {
  const { user, team, manager, clock } = await hubContext(event)
  const { season: asked, from, to } = getQuery(event)
  const isDate = (v: unknown): v is string => typeof v === 'string' && isIsoDate(v)
  const season = isDate(from) && isDate(to) ? null : await (typeof asked === 'string' && asked ? findSeason(asked) : currentSeason())
  if (season === undefined) notFound('Season')
  const period = season ? { from: season.start_date, to: season.end_date, season: season.slug } : { from: String(from), to: String(to), season: null }
  return teamAttendance(team.id, period, manager ? null : user.id, await hubPeople(team.id), clock)
})
