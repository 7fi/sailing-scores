import { rosterAddInput } from '../../../../../../shared/validation/schemas'
import { addToRoster, findSeasonOrFail } from '../../../../../db/queries/rosters'

/** Put sailors on a season's roster, with new records for the people who have none. */
export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  const input = await readInput(event, rosterAddInput)
  return addToRoster(team.id, await findSeasonOrFail(input.season), input)
})
