import { notificationInput } from '../../../shared/validation/schemas'
import { notificationSettings, setNotification } from '../../db/queries/notifications'

/** Turn one kind of notification on or off, or all of them. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { kind, on } = await readInput(event, notificationInput)
  await setNotification(user.id, kind, on)
  return notificationSettings(user.id)
})
