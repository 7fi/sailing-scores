import { z } from 'zod'
import { createClaim } from '../../db/queries/account'

/** Ask to be linked to a sailor record; a manager of the sailor's team approves it. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { sailor } = await readInput(event, z.object({ sailor: z.string().min(1) }))
  await createClaim(user.id, sailor)
  return { ok: true }
})
