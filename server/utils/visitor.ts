import type { H3Event } from 'h3'
import { NOT_COUNTED, VISITOR_COOKIE } from '../../shared/utils/visits'

/**
 * Count this browser under a new random number, or not at all. The server sets the cookie because Safari deletes
 * the ones a page sets itself after a week, which would make everyone with an iPhone a new visitor every week.
 */
export function setVisitor(event: H3Event, counted: boolean) {
  setCookie(event, VISITOR_COOKIE, counted ? crypto.randomUUID() : NOT_COUNTED, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
}
