import { lastDayIn, teamRankings } from '../../../db/queries/rankings'
import { teamSailors } from '../../../db/queries/teams'
import { seasonSlugFor } from '../../../../shared/utils/format'
import type { TeamRoster } from '../../../../shared/types/api'

/**
 * A team's sailors and rankings: now, on a past ranking day (`?day=`, which counts what had been sailed that
 * season by then), or for a whole season (`?season=`, with the last rankings in it).
 */
export default defineEventHandler(async (event) => {
  const day = rankingDay(event)
  const { seasonId, ...ctx } = await resolveTeamSeason(event, day && seasonSlugFor(day))
  const season = day ? undefined : getQuery(event).season
  const last = season ? await lastDayIn(ctx.season.slug) : day
  const rankings = season && !last ? null : await teamRankings(ctx.team.id, last)
  const roster: TeamRoster = { ...(await teamSailors(ctx.team.id, seasonId, rankings?.day ?? null, day)), rankings }
  return { ...ctx, ...roster }
})
