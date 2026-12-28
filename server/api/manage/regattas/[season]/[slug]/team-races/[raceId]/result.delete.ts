import { clearTeamRace } from '../../../../../../../db/queries/teamScoring'

/** Make a race one that has not been sailed again. */
export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await clearTeamRace(row.id, requireIdParam(event, 'raceId'))
  return { ok: true }
})
