import { z } from 'zod'
import { setRegattaFinal } from '../../../../../db/queries/manageRegattas'

/** Finalize a regatta (scorers), which locks it, or reopen it (admins only). */
export default defineEventHandler(async (event) => {
  const { row, access } = await regattaContext(event)
  const { final } = await readInput(event, z.object({ final: z.boolean() }))
  if (!final && !access.admin) fail(403, 'Only a site admin can reopen a final regatta.')
  await setRegattaFinal(row.id, final)
  return { ok: true }
})
