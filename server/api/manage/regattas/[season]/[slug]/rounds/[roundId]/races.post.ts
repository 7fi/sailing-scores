import { teamPairingInput } from '../../../../../../../../shared/validation/schemas'
import { addRace } from '../../../../../../../db/queries/teamRounds'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  const input = await readInput(event, teamPairingInput)
  await addRace(row.id, requireIdParam(event, 'roundId'), input.entryIds)
  return { ok: true }
})
