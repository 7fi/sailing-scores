import type { Hub } from '../../../../shared/types/hub'
import { hubPeople, removedSailors } from '../../../db/queries/hub'
import { hubChannels } from '../../../db/queries/hubChannels'
import { practicesToAnswer } from '../../../db/queries/hubPractices'
import { hasDevice } from '../../../db/queries/push'
import { today as todayOf } from '../../../notifications/rules'

/** What every page of a team's hub needs: the team, its people and the channels this user can see. */
export default defineEventHandler(async (event): Promise<Hub> => {
  const { user, team, manager, clock } = await hubContext(event)
  const today = todayOf(clock)
  const [channels, people, toAnswer, notified, removed] = await Promise.all([
    hubChannels(team.id, user.id, manager),
    hubPeople(team.id),
    practicesToAnswer(team.id, user.id, today),
    hasDevice(user.id),
    manager ? removedSailors(team.id) : [],
  ])
  const { id: _id, ...publicTeam } = team
  return { team: publicTeam, manager, today, channels, people, toAnswer, notified, removed }
})
