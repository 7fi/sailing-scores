import { teamRoundMove } from '../../../../../../../../shared/validation/schemas'
import { moveRound } from '../../../../../../../db/queries/teamRounds'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  const input = await readInput(event, teamRoundMove)
  await moveRound(row.id, requireIdParam(event, 'roundId'), input.by)
  return { ok: true }
})
