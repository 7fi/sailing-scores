import { seasonOrder } from '../../../../shared/utils/format'
import { teamNationals } from '../../../db/queries/championships'
import { comingForTeam } from '../../../db/queries/schedule'
import { currentSeason } from '../../../db/queries/seasons'
import { teamRegattas } from '../../../db/queries/teams'

/**
 * A team's regattas in one season (`?season=`, default current) and the national championships it's in. In that season or a
 * later one, also the regattas it's scheduled for from now on.
 */
export default defineEventHandler(async (event) => {
  const { seasonId, ...ctx } = await resolveTeamSeason(event)
  const [today, now] = [requestToday(event), await currentSeason()]
  const [regattas, nationals, coming] = await Promise.all([
    teamRegattas(ctx.team.id, seasonId),
    teamNationals(ctx.team.slug, ctx.season.slug, today),
    now && seasonOrder(ctx.season.slug) < seasonOrder(now.slug) ? [] : comingForTeam(ctx.team.id, today),
  ])
  // One that's under way is among the season's.
  return { ...ctx, regattas, nationals, coming: coming.filter((c) => c.regatta.status === 'scheduled') }
})
