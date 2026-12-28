import { teamRaceOrderInput } from '../../../../../../../../shared/validation/schemas'
import { orderRaces } from '../../../../../../../db/queries/teamRounds'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  const input = await readInput(event, teamRaceOrderInput)
  await orderRaces(row.id, requireIdParam(event, 'roundId'), input.raceIds)
  return { ok: true }
})
