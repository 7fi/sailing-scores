import { setNotification } from '../db/queries/notifications'

/**
 * Turn off the kind of email a link is for, or all of them with `?all=1`. The unsubscribe page posts here,
 * and so do mail programs with their own Unsubscribe button, to the address in the List-Unsubscribe header. That
 * address has to be the page's, since programs without the button open it. There's no session involved: the token says who.
 */
export default defineEventHandler(async (event) => {
  const { userId, kind } = unsubscribeLink(event)
  await setNotification(userId, 'email', getQuery(event).all === '1' ? 'all' : kind, false)
  return { ok: true }
})
