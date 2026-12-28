import { teamRequestInput } from '../../../../shared/validation/schemas'
import { askToManage } from '../../../db/queries/teamRequests'

/** Ask to manage a team. A site admin or one of the team's managers decides. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await askToManage(user.id, await readInput(event, teamRequestInput))
  return { ok: true }
})
