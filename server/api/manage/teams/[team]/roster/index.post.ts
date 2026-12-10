import { rosterAddInput } from '../../../../../../shared/validation/schemas'
import { addToRoster, createSailor, findSeasonOrFail } from '../../../../../db/queries/manageTeams'

/** Add existing team sailors to a season's roster ({ sailorIds }), or create a new sailor ({ firstName, … }). */
export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  const input = await readInput(event, rosterAddInput)
  const season = await findSeasonOrFail(input.season)
  if ('sailorIds' in input) {
    await addToRoster(team.id, season.id, input.sailorIds)
    return { ok: true }
  }
  return createSailor(team.id, season.id, input)
})
