import type { CalendarFeed } from '../../../shared/types/api'
import { calendarInput } from '../../../shared/validation/schemas'
import { calendarToken } from '../../calendar/address'
import { calendarKey, calendarTeams, replaceCalendarKey } from '../../db/queries/calendar'

/** The address of the signed-in user's calendar, made the first time they ask. `replace` ends the old one. */
export default defineEventHandler(async (event): Promise<CalendarFeed> => {
  const user = await requireUser(event)
  const { replace } = await readInput(event, calendarInput)
  const secret = useRuntimeConfig().betterAuthSecret
  if (!secret) fail(503, "This site can't make calendars yet.")
  if (replace) await replaceCalendarKey(user.id)
  const [key, teams] = await Promise.all([calendarKey(user.id), calendarTeams(user.id)])
  return { address: `${siteUrl()}/calendar/${calendarToken(key, secret)}.ics`, teams }
})
