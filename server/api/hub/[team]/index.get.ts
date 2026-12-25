import type { Hub } from '../../../../shared/types/hub'
import { todayIn } from '../../../../shared/utils/weekend'
import { hubPeople, removedSailors } from '../../../db/queries/hub'
import { hubChannels } from '../../../db/queries/hubChannels'

/** What every page of a team's hub needs: the team, its people and the channels this user can see. */
export default defineEventHandler(async (event): Promise<Hub> => {
  const { user, team, manager } = await hubContext(event)
  const [channels, people, removed] = await Promise.all([
    hubChannels(team.id, user.id, manager),
    hubPeople(team.id),
    manager ? removedSailors(team.id) : [],
  ])
  const { id: _id, ...publicTeam } = team
  return { team: publicTeam, manager, today: todayIn(useRuntimeConfig().timezone), channels, people, removed }
})
