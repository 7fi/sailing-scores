import { notificationInput } from '../../../shared/validation/schemas'
import { notificationSettings, setNotification } from '../../db/queries/notifications'

/** Turn one kind of notification on or off, or all of them, by email or on the user's devices. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { via, kind, on } = await readInput(event, notificationInput)
  await setNotification(user.id, via, kind, on)
  return notificationSettings(user.id)
})
