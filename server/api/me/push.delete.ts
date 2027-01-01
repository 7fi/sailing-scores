import { removeDevice } from '../../db/queries/push'

/** No more notifications on this browser. */
export default defineEventHandler(async (event) => {
  await removeDevice(await requireSessionId(event))
  return { ok: true }
})
