import { createHash } from 'node:crypto'
import type { H3Event } from 'h3'
import { readCalendarToken } from '../../calendar/address'
import { icsCalendar } from '../../calendar/ics'
import { calendarOf, calendarOwner } from '../../db/queries/calendar'

/** For one calendar. A phone and a laptop each ask every 5 minutes at most. */
const limit = createLimit(120, 60 * 60 * 1000)

const GONE = 'This calendar address has been replaced, or was never right. There is a new one on your profile.'

/** An error that's thrown can be logged, and answered, with the address it happened at. This says it in plain text instead. */
function refuse(event: H3Event, status: number, message: string, headers: Record<string, string | number> = {}) {
  setResponseStatus(event, status)
  setHeaders(event, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...headers })
  return message
}

/**
 * Someone's calendar, at `/calendar/{token}.ics`: calendar programs ask for it every few hours, without logging in. The
 * token is as good as a password, so nothing here may put the address in a log.
 */
export default defineEventHandler(async (event) => {
  setHeaders(event, { 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' })
  if (event.method !== 'GET' && event.method !== 'HEAD') return refuse(event, 405, 'This is only for reading.', { allow: 'GET, HEAD' })
  const key = readCalendarToken((getRouterParam(event, 'file') ?? '').replace(/\.ics$/, ''), useRuntimeConfig().betterAuthSecret)
  if (!key) return refuse(event, 404, GONE)
  if (!limit.take(key)) return refuse(event, 429, 'This calendar has been asked for too often. Try again in an hour.', { 'retry-after': 3600 })

  let ics: string
  try {
    const owner = await calendarOwner(key)
    if (!owner) return refuse(event, 404, GONE)
    ics = icsCalendar(await calendarOf(owner, { clock: siteClock(), site: siteUrl() }))
  } catch (err) {
    console.error('Could not make a calendar:', err instanceof Error ? err.stack : err)
    return refuse(event, 503, 'The calendar could not be read. Try again in a while.', { 'retry-after': 600 })
  }

  const etag = `"${createHash('sha256').update(ics).digest('base64url').slice(0, 27)}"`
  setHeaders(event, { etag, 'cache-control': 'private, no-cache' })
  if (getHeader(event, 'if-none-match')?.split(',').some((t) => t.trim().replace(/^W\//, '') === etag)) {
    setResponseStatus(event, 304)
    return null
  }
  setHeaders(event, { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="sailing.ics"' })
  return ics
})
