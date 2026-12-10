import { findSeasonOrFail, manageRoster } from '../../../../../db/queries/manageTeams'
import { currentSeason, listSeasons } from '../../../../../db/queries/seasons'

/** The roster editor for `?season=` (default: the current season). Lists every season, so managers can set up the next one. */
export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  const requested = getQuery(event).season
  const season = typeof requested === 'string' && requested ? await findSeasonOrFail(requested) : await currentSeason()
  if (!season) notFound('Season')
  const seasons = (await listSeasons()).map((s) => ({ slug: s.slug, name: s.name }))
  const { id: _id, ...publicTeam } = team
  return { team: publicTeam, ...(await manageRoster(team.id, season, seasons)) }
})
