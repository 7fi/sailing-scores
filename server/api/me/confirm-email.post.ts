import { notificationSettings } from '../../db/queries/notifications'

const limit = createLimit(3, 60 * 60 * 1000)

/** Send the signed-in user another link to confirm their address. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event)
  if (!canEmail()) fail(409, "This site can't send email yet.")
  if ((await notificationSettings(user.id))?.confirmed) fail(409, 'Your address is already confirmed. Reload the page.')
  if (!limit.take(user.id)) fail(429, "We've sent several links already. Look in your spam folder, or try again in an hour.")
  try {
    await useAuth().api.sendVerificationEmail({ body: { email: user.email }, headers: event.headers })
  } catch (err) {
    console.error('Could not send a confirmation email:', err)
    fail(502, "The email couldn't be sent. Try again in a while.")
  }
  return { ok: true }
})
