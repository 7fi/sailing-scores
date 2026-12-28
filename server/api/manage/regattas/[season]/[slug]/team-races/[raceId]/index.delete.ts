import { deleteTeamRace } from '../../../../../../../db/queries/teamRounds'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await deleteTeamRace(row.id, requireIdParam(event, 'raceId'))
  return { ok: true }
})
