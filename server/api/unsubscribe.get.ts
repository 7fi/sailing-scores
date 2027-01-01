import type { UnsubscribeLink } from '../../shared/types/api'
import { notificationSettings } from '../db/queries/notifications'

/** What an unsubscribe link (`?token=`) is for. Only looks: mail scanners open links, so turning off takes the POST in server/routes. */
export default defineEventHandler(async (event): Promise<UnsubscribeLink> => {
  const { userId, kind } = unsubscribeLink(event)
  const settings = await notificationSettings(userId)
  if (!settings) fail(404, OLD_LINK)
  const { on, kinds } = settings.choices.email
  return { kind, off: !on || !kinds[kind], allOff: !on }
})
