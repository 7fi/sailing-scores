import { teamPenaltyInput } from '../../../../../../../shared/validation/schemas'
import { addTeamPenalty } from '../../../../../../db/queries/teamScoring'

/** Take wins off a team's record, or add losses to it. */
export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await addTeamPenalty(row.id, await readInput(event, teamPenaltyInput))
  return { ok: true }
})
