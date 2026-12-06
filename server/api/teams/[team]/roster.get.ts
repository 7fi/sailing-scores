import { seasonRoster } from '../../../db/queries/teams'

/** A team's roster in one season (`?season=`, default current). */
export default defineEventHandler(async (event) => {
  const { seasonId, ...ctx } = await resolveTeamSeason(event)
  return { ...ctx, roster: await seasonRoster(ctx.team.id, seasonId) }
})
