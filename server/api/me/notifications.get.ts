import { notificationSettings } from '../../db/queries/notifications'

/** Which notifications the signed-in user gets, and whether their address is confirmed. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  return notificationSettings(user.id)
})
