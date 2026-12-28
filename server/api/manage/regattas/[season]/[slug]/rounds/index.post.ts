import { teamRoundInput } from '../../../../../../../shared/validation/schemas'
import { addRound } from '../../../../../../db/queries/teamRounds'

/** Add a round of team racing: a round robin of some teams, a sail-off, or one to add races to. */
export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await addRound(row.id, await readInput(event, teamRoundInput))
  return { ok: true }
})
