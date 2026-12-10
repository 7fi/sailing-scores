import { z } from 'zod'
import { DIVISIONS } from '../../../../../../../shared/scoring'
import { deleteRace } from '../../../../../../db/queries/scoring'

/** DELETE ?number=3&division=A (no division in combined scoring). */
export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  const parsed = z
    .object({ number: z.coerce.number().int().positive(), division: z.enum(DIVISIONS).optional() })
    .safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Give the race number and division.')
  await deleteRace(row.id, parsed.data.number, parsed.data.division ?? null)
  return { ok: true }
})
