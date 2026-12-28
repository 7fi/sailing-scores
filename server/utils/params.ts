import type { H3Event } from 'h3'
import { todayIn } from '../../shared/utils/weekend'

/** Read a required route param or throw 404. */
export function requireParam(event: H3Event, name: string): string {
  const value = getRouterParam(event, name)
  if (!value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return decodeURIComponent(value)
}

export function notFound(what: string): never {
  throw createError({ statusCode: 404, statusMessage: `${what} not found` })
}

/** Today, where the site is or in the time zone given. In development `?today=yyyy-mm-dd` picks another day. */
export function requestToday(event: H3Event, timeZone = useRuntimeConfig().timezone): string {
  const asked = getQuery(event).today
  if (import.meta.dev && typeof asked === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(asked)) return asked
  return todayIn(timeZone)
}

/** `?skip=`, how many of a list the page already has. */
export function requestSkip(event: H3Event): number {
  const skip = Number(getQuery(event).skip)
  return Number.isSafeInteger(skip) && skip > 0 ? skip : 0
}
