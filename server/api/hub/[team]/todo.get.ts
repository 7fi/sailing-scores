import { hubPeople } from '../../../db/queries/hub'
import { hubTodo } from '../../../db/queries/hubTodo'

/** What this user has left to do for the team. */
export default defineEventHandler(async (event) => {
  const { user, team, manager, clock } = await hubContext(event)
  return { todo: await hubTodo(team.id, user.id, manager, await hubPeople(team.id), clock) }
})
