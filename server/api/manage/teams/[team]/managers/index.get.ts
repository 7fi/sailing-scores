import { teamManagers } from '../../../../../db/queries/manageTeams'

export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  return teamManagers(team.id)
})
