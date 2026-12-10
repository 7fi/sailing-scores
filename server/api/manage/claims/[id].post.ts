import { z } from 'zod'
import { decideClaim } from '../../../db/queries/account'

export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { approve } = await readInput(event, z.object({ approve: z.boolean() }))
  await decideClaim(requireIdParam(event, 'id'), user.id, approve)
  return { ok: true }
})
