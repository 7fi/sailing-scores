import { sailorWeekends } from '../../../db/queries/hubAvailability'

/** The coming weekends with a regatta, and whether this user, or `?person=` for a manager, can make them. */
export default defineEventHandler(async (event) => {
  const { team, person, clock } = await weekendsContext(event)
  return sailorWeekends(team.id, person, requestToday(event, clock.timeZone))
})
