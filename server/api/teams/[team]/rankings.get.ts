import { teamRankings } from '../../../db/queries/rankings'

/** Where a team and its sailors are ranked, and every ranking the team has been in. */
export default defineEventHandler(async (event) => {
  const { team } = await resolveTeamSeason(event)
  return { team, rankings: await teamRankings(team.id) }
})
