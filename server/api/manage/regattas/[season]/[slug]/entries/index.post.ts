import { z } from 'zod'
import { addEntry } from '../../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  const { teamId } = await readInput(event, z.object({ teamId: z.number().int().positive() }))
  await addEntry(row.id, teamId)
  return { ok: true }
})
