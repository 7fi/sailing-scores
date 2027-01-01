import { feedbackInput } from '../../shared/validation/schemas'
import { addFeedback } from '../db/queries/feedback'

const HOUR = 60 * 60 * 1000
/** From one person: their account, or without one their IP address, which is only kept in memory. */
const each = createLimit(5, HOUR)
/** From everyone together, in case someone finds a way around that. */
const all = createLimit(60, HOUR)

/** A bug, question or idea for the site's admins, from anyone. */
export default defineEventHandler(async (event) => {
  const input = await readInput(event, feedbackInput)
  // A field that people don't see and programs fill in. They hear that it worked, so they don't try another way.
  if (input.website) return { ok: true }
  const user = await getSessionUser(event)
  // Railway's edge proxy sets X-Real-IP to the client address.
  const who = user ? `account ${user.id}` : `address ${getHeader(event, 'x-real-ip') ?? getRequestIP(event) ?? ''}`
  if (!each.take(who)) fail(429, "You've sent several messages already. Try again in an hour, or write on Discord.")
  if (!all.take('')) fail(429, 'A lot of messages are coming in right now. Try again in an hour, or write on Discord.')
  await addFeedback(user?.id ?? null, input)
  return { ok: true }
})
