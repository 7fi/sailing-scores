import { managerInput } from '../../../../../../shared/validation/schemas'
import { addManager } from '../../../../../db/queries/manageTeams'

/** Add a manager by email, or change an existing manager's role. */
export default defineEventHandler(async (event) => {
  const { user, team } = await teamContext(event)
  const { email, role } = await readInput(event, managerInput)
  await addManager(team.id, email, role, user.id)
  return { ok: true }
})
