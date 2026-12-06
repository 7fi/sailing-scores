import type { H3Event } from 'h3'

/** Read a required route param or throw 404. */
export function requireParam(event: H3Event, name: string): string {
  const value = getRouterParam(event, name)
  if (!value) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return decodeURIComponent(value)
}

export function notFound(what: string): never {
  throw createError({ statusCode: 404, statusMessage: `${what} not found` })
}
