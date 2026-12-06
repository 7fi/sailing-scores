import { teamRegattas } from '../../../db/queries/teams'

/** A team's regattas in one season (`?season=`, default current). */
export default defineEventHandler(async (event) => {
  const { seasonId, ...ctx } = await resolveTeamSeason(event)
  return { ...ctx, regattas: await teamRegattas(ctx.team.id, seasonId) }
})
