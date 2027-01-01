import { APIError } from 'better-auth/api'
import { deleteAccountInput } from '../../../shared/validation/schemas'
import { deleteAccount } from '../../db/queries/deleteAccount'

/** Wrong passwords: someone at a browser that was left logged in shouldn't get to guess. */
const tries = createLimit(10, 60 * 60 * 1000)

/** Delete the signed-in user's account, once they've given their password again. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  const { password } = await readInput(event, deleteAccountInput)
  if (!tries.take(user.id)) fail(429, 'Too many tries. Wait an hour, then try again.')
  await useAuth()
    .api.verifyPassword({ body: { password }, headers: event.headers })
    .catch((err) => {
      if (err instanceof APIError) fail(422, "That's not your password.")
      throw err
    })
  const teams = await deleteAccount(user.id)
  // Whoever has the hub open loads it again, without them. Their own other windows find out that they're logged out.
  for (const team of teams) sendToHub(team, { type: 'ready' })
  return { ok: true }
})
