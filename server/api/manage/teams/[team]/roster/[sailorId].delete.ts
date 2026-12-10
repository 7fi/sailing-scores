import { findSeasonOrFail, removeFromRoster } from '../../../../../db/queries/manageTeams'

/** DELETE ?season=f26 */
export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  const season = getQuery(event).season
  if (typeof season !== 'string') fail(400, 'Give the season.')
  const { id } = await findSeasonOrFail(season)
  await removeFromRoster(team.id, id, requireIdParam(event, 'sailorId'))
  return { ok: true }
})
