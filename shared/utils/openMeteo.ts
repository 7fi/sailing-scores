import { addDays } from './weekend'

/**
 * Asking Open-Meteo (https://open-meteo.com) for the wind on given days. Used by the pages, which ask from the
 * browser (app/services/weather.ts), and by the scripts that store the wind of past regattas (server/db/wind/).
 */

export const FORECAST = 'https://api.open-meteo.com/v1/forecast'
export const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive'

/** Knots and °F, with times local to each place. */
export const UNITS = { wind_speed_unit: 'kn', temperature_unit: 'fahrenheit', timezone: 'auto' } as const
export const HOURLY_WIND = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m'

/** The forecast endpoint also serves recent past days; older dates come from the archive. */
const FORECAST_PAST_DAYS = 80
const FORECAST_AHEAD_DAYS = 15

export interface WindRequest {
  url: string
  query: Record<string, string>
}

/**
 * The requests for the hourly wind at a place from `start` to `end`: at most two, the archive for older days and
 * the forecast for recent and coming ones. Days more than 15 days ahead are left out.
 */
export function windRequests(latitude: number, longitude: number, start: string, end: string, today: string): WindRequest[] {
  const recentFrom = addDays(today, -FORECAST_PAST_DAYS)
  const lastDay = addDays(today, FORECAST_AHEAD_DAYS)
  const ask = (url: string, from: string, to: string): WindRequest => ({
    url,
    query: { latitude: latitude.toFixed(4), longitude: longitude.toFixed(4), hourly: HOURLY_WIND, start_date: from, end_date: to, ...UNITS },
  })
  return [
    ...(start < recentFrom ? [ask(ARCHIVE, start, end < recentFrom ? end : addDays(recentFrom, -1))] : []),
    ...(end >= recentFrom && start <= lastDay ? [ask(FORECAST, start < recentFrom ? recentFrom : start, end > lastDay ? lastDay : end)] : []),
  ]
}
