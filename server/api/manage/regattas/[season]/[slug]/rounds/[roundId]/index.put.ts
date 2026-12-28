import { teamRoundChanges } from '../../../../../../../../shared/validation/schemas'
import { updateRound } from '../../../../../../../db/queries/teamRounds'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await updateRound(row.id, requireIdParam(event, 'roundId'), await readInput(event, teamRoundChanges))
  return { ok: true }
})
