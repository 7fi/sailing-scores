/** One polite request at a time to Open-Meteo, for the wind on past days. */
import { windRequests } from '../../../shared/utils/openMeteo'
import { summarizeDays, type HourlyWind, type WindSummary } from '../../../shared/utils/wind'
import type { WindWindow } from './plan'

/**
 * Open-Meteo has had enough of us for a while: `minutely` limits pass in a minute, others take an hour or a day.
 * Its free limits are 600 requests a minute, 5,000 an hour and 10,000 a day.
 */
export class TooManyRequests extends Error {
  readonly minutely: boolean
  constructor(reason: string) {
    super(reason)
    this.name = 'TooManyRequests'
    this.minutely = /minute/i.test(reason)
  }
}

/** Nothing about this site or who runs it goes along: only a place and days. */
async function hourlyWind(url: string, query: Record<string, string>): Promise<HourlyWind> {
  const res = await fetch(`${url}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(20_000) })
  const body = (await res.json().catch(() => ({}))) as { hourly?: HourlyWind; reason?: string }
  if (res.status === 429) throw new TooManyRequests(body.reason ?? 'Too many requests')
  if (!res.ok || !body.hourly) throw new Error(`Open-Meteo answered ${res.status}: ${body.reason ?? 'no wind in it'}`)
  return body.hourly
}

/** The wind on the days wanted. Ones Open-Meteo doesn't have yet (the last day or two) are left out. */
export async function fetchWind(window: WindWindow, today: string): Promise<WindSummary[]> {
  const days: WindSummary[] = []
  for (const { url, query } of windRequests(window.latitude, window.longitude, window.start, window.end, today)) {
    days.push(...summarizeDays(await hourlyWind(url, query)))
  }
  return days.filter((d) => window.days.includes(d.date))
}
