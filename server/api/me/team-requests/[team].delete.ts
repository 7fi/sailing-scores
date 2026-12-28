import { withdrawRequest } from '../../../db/queries/teamRequests'

/** Take back an open request to manage a team. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  await withdrawRequest(user.id, requireParam(event, 'team'))
  return { ok: true }
})
