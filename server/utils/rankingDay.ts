import type { H3Event } from 'h3'

/** `?day=yyyy-mm-dd`, for the rankings as they were then. Anything else means the latest. */
export function rankingDay(event: H3Event): string | undefined {
  const { day } = getQuery(event)
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined
}
