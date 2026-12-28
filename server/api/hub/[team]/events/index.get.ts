import { isIsoDate } from '../../../../../shared/utils/calendar'
import { addTeamRegattas, hubEvents } from '../../../../db/queries/hubEvents'

/** The team's events and regattas between `?from=` and `?to=` (dates, both optional and included). */
export default defineEventHandler(async (event) => {
  const { user, team, manager } = await hubContext(event)
  const { from, to } = getQuery(event)
  const date = (v: unknown) => (typeof v === 'string' && isIsoDate(v) ? v : null)
  await addTeamRegattas(team.id)
  return { events: await hubEvents(team.id, { userId: user.id, manager, clock: hubClock() }, date(from), date(to)) }
})
