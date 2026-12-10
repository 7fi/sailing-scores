import { regattaInput } from '../../../../shared/validation/schemas'
import { isSiteAdmin, managedTeams } from '../../../db/queries/access'
import { createRegatta } from '../../../db/queries/manageRegattas'

/** Create a regatta. Returns its season and slug. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const input = await readInput(event, regattaInput)
  const [admin, teams] = await Promise.all([isSiteAdmin(user.id), managedTeams(user.id)])
  if (!admin && !teams.length) fail(403, 'Only team managers can create regattas.')
  return createRegatta(input, user.id, admin, teams.map((t) => t.id))
})
