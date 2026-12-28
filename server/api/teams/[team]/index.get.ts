import { seasonOrder } from '../../../../shared/utils/format'
import { todayIn } from '../../../../shared/utils/weekend'
import { comingForTeam } from '../../../db/queries/schedule'
import { currentSeason } from '../../../db/queries/seasons'
import { teamRegattas } from '../../../db/queries/teams'

/** A team's regattas in one season (`?season=`, default current), and in that one or a later one the regattas it's scheduled for from now on. */
export default defineEventHandler(async (event) => {
  const { seasonId, ...ctx } = await resolveTeamSeason(event)
  const now = await currentSeason()
  const [regattas, coming] = await Promise.all([
    teamRegattas(ctx.team.id, seasonId),
    now && seasonOrder(ctx.season.slug) < seasonOrder(now.slug) ? [] : comingForTeam(ctx.team.id, todayIn(useRuntimeConfig().timezone)),
  ])
  // One that's under way is among the season's.
  return { ...ctx, regattas, coming: coming.filter((c) => c.regatta.status === 'scheduled') }
})
