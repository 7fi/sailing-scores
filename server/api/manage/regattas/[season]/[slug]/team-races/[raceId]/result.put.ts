import { teamRaceInput } from '../../../../../../../../shared/validation/schemas'
import { saveTeamRace } from '../../../../../../../db/queries/teamScoring'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await saveTeamRace(row.id, requireIdParam(event, 'raceId'), await readInput(event, teamRaceInput))
  return { ok: true }
})
