import { z } from 'zod'
import { decideRequest } from '../../../db/queries/teamRequests'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { approve } = await readInput(event, z.object({ approve: z.boolean() }))
  await decideRequest(requireIdParam(event, 'id'), user.id, approve)
  return { ok: true }
})
