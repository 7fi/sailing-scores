import { pushDeviceInput } from '../../../shared/validation/schemas'
import { saveDevice } from '../../db/queries/push'
import { isPushService } from '../../push/services'

/** Send this browser notifications, until its session ends. The browser says it again now and then, as its address can change. */
export default defineEventHandler(async (event) => {
  const sessionId = await requireSessionId(event)
  if (!pushKey()) fail(409, "This site can't send notifications.")
  const { endpoint, keys, first } = await readInput(event, pushDeviceInput)
  if (!isPushService(endpoint)) fail(422, "This browser's notifications aren't supported.")
  await saveDevice({ sessionId, endpoint, ...keys })
  if (first) pushHello({ endpoint, ...keys }).catch((err) => console.error('Could not send the first notification:', err))
  return { ok: true }
})
