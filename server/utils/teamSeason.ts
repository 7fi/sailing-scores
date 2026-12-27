import type { H3Event } from 'h3'
import { teamRanks } from '../db/queries/rankings'
import { currentSeason, findSeason } from '../db/queries/seasons'
import { findTeam, teamSeasons } from '../db/queries/teams'

/**
 * The team from the route and the season from `?season=` (the current season by default),
 * plus the team's seasons for the picker and its ranks for the header. Shared by every team tab.
 */
export async function resolveTeamSeason(event: H3Event) {
  const team = await findTeam(requireParam(event, 'team'))
  if (!team) notFound('Team')

  const requested = getQuery(event).season
  const [season, seasons, ranks] = await Promise.all([
    typeof requested === 'string' && requested ? findSeason(requested) : currentSeason(),
    teamSeasons(team.id),
    teamRanks(team.id),
  ])
  if (!season) notFound('Season')

  return {
    team,
    seasonId: season.id,
    season: { slug: season.slug, name: season.name },
    seasons: seasons.map((s) => ({ slug: s.slug, name: s.name })),
    ranks,
  }
}
