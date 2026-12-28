import type { H3Event } from 'h3'
import { readUnsubscribeToken } from '../notifications/unsubscribe'

export const OLD_LINK = 'This link is incomplete or too old. Log in to choose which emails you get.'

/** Who and what the request's unsubscribe link (`?token=`) is for, or 404. */
export function unsubscribeLink(event: H3Event) {
  return readUnsubscribeToken(getQuery(event).token, useRuntimeConfig().betterAuthSecret) ?? fail(404, OLD_LINK)
}
