import { rosterReviewInput } from '../../../../../../shared/validation/schemas'
import { findSeasonOrFail, reviewRoster } from '../../../../../db/queries/rosters'

/** Who a list of names could be, before adding them to a season's roster. Saves nothing. */
export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  const input = await readInput(event, rosterReviewInput)
  return reviewRoster(team.id, await findSeasonOrFail(input.season), input)
})
