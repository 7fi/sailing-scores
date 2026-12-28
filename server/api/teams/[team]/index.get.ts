import { teamNationals } from '../../../db/queries/championships'
import { teamRegattas } from '../../../db/queries/teams'

/** A team's regattas in one season (`?season=`, default current), and the national championships it's in. */
export default defineEventHandler(async (event) => {
  const { seasonId, ...ctx } = await resolveTeamSeason(event)
  const [regattas, nationals] = await Promise.all([
    teamRegattas(ctx.team.id, seasonId),
    teamNationals(ctx.team.slug, ctx.season.slug, requestToday(event)),
  ])
  return { ...ctx, regattas, nationals }
})
