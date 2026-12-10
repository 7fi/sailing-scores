import { seasonInput } from '../../../../shared/validation/schemas'
import { createSeason } from '../../../db/queries/account'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return createSeason(await readInput(event, seasonInput))
})
