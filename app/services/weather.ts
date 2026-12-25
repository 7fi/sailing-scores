/**
 * Open-Meteo (https://open-meteo.com): forecasts, past weather and water conditions.
 * Every call to it goes through this module. It is called directly (from the browser, or the server
 * while rendering), not through this app's API. Free, no key; the data is CC BY 4.0, so pages that
 * show it credit Open-Meteo.
 */
import { addDays } from '~~/shared/utils/weekend'
import { summarizeDays, type HourlyWind, type WindSummary } from '~~/shared/utils/wind'

const FORECAST = 'https://api.open-meteo.com/v1/forecast'
const ARCHIVE = 'https://archive-api.open-meteo.com/v1/archive'
const MARINE = 'https://marine-api.open-meteo.com/v1/marine'

/** Knots and °F, with times local to each place. */
const UNITS = { wind_speed_unit: 'kn', temperature_unit: 'fahrenheit', timezone: 'auto' } as const
const HOURLY_WIND = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m'
const CURRENT = 'wind_speed_10m,wind_gusts_10m,wind_direction_10m,temperature_2m,weather_code'
/** The forecast endpoint also serves recent past days; older dates come from the archive. */
const FORECAST_PAST_DAYS = 80
const FORECAST_AHEAD_DAYS = 15

export interface Conditions {
  /** Local time of the reading, "2026-12-09T18:45". */
  time: string
  windSpeed: number
  windGusts: number | null
  windDirection: number | null
  temperature: number | null
  weatherCode: number | null
}

interface RawCurrent {
  time: string
  wind_speed_10m: number
  wind_gusts_10m?: number
  wind_direction_10m?: number
  temperature_2m?: number
  weather_code?: number
}
const toConditions = (c: RawCurrent): Conditions => ({
  time: c.time,
  windSpeed: c.wind_speed_10m,
  windGusts: c.wind_gusts_10m ?? null,
  windDirection: c.wind_direction_10m ?? null,
  temperature: c.temperature_2m ?? null,
  weatherCode: c.weather_code ?? null,
})

export interface DayForecast {
  date: string
  /** Wind during sailing hours (10:00–16:00), or null if missing. */
  wind: WindSummary | null
  tempMax: number | null
  tempMin: number | null
  /** Highest chance of rain that day, %. */
  rainChance: number | null
  weatherCode: number | null
}

export interface Forecast {
  timezone: string
  current: Conditions
  days: DayForecast[]
}

/** Now and the next `days` days at one point. */
export async function forecast(latitude: number, longitude: number, days = 7): Promise<Forecast> {
  const res = await $fetch<{
    timezone: string
    current: RawCurrent
    hourly: HourlyWind
    daily: {
      time: string[]
      temperature_2m_max: (number | null)[]
      temperature_2m_min: (number | null)[]
      precipitation_probability_max: (number | null)[]
      weather_code: (number | null)[]
    }
  }>(FORECAST, {
    query: {
      latitude: latitude.toFixed(4),
      longitude: longitude.toFixed(4),
      current: CURRENT,
      hourly: HOURLY_WIND,
      daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code',
      forecast_days: days,
      ...UNITS,
    },
  })
  const wind = new Map(summarizeDays(res.hourly).map((w) => [w.date, w]))
  return {
    timezone: res.timezone,
    current: toConditions(res.current),
    days: res.daily.time.map((date, i) => ({
      date,
      wind: wind.get(date) ?? null,
      tempMax: res.daily.temperature_2m_max[i] ?? null,
      tempMin: res.daily.temperature_2m_min[i] ?? null,
      rainChance: res.daily.precipitation_probability_max[i] ?? null,
      weatherCode: res.daily.weather_code[i] ?? null,
    })),
  }
}

/** Water temperature and wave height now. Both null inland (lakes and rivers have no marine data). */
export async function waterConditions(latitude: number, longitude: number) {
  try {
    const res = await $fetch<{ current?: { sea_surface_temperature?: number | null; wave_height?: number | null } }>(MARINE, {
      query: {
        latitude: latitude.toFixed(4),
        longitude: longitude.toFixed(4),
        current: 'sea_surface_temperature,wave_height',
        temperature_unit: 'fahrenheit',
        length_unit: 'imperial',
        timezone: 'auto',
      },
    })
    return { waterTemp: res.current?.sea_surface_temperature ?? null, waveHeight: res.current?.wave_height ?? null }
  } catch {
    return { waterTemp: null, waveHeight: null }
  }
}

async function hourlyWind(url: string, latitude: number, longitude: number, start: string, end: string) {
  const res = await $fetch<{ hourly: HourlyWind }>(url, {
    query: {
      latitude: latitude.toFixed(4),
      longitude: longitude.toFixed(4),
      hourly: HOURLY_WIND,
      start_date: start,
      end_date: end,
      ...UNITS,
    },
  })
  return summarizeDays(res.hourly)
}

/**
 * Wind during sailing hours on each day from `start` to `end`: what blew on past days, the forecast
 * for coming ones. Uses at most two requests (the archive for older days, the forecast endpoint for
 * recent and coming ones). Days more than 15 days ahead are left out.
 */
export async function windOnDays(
  latitude: number,
  longitude: number,
  start: string,
  end: string,
  today: string,
): Promise<Map<string, WindSummary>> {
  const recentFrom = addDays(today, -FORECAST_PAST_DAYS)
  const lastDay = addDays(today, FORECAST_AHEAD_DAYS)
  const requests: Promise<WindSummary[]>[] = []
  if (start < recentFrom) {
    const archiveEnd = end < recentFrom ? end : addDays(recentFrom, -1)
    requests.push(hourlyWind(ARCHIVE, latitude, longitude, start, archiveEnd))
  }
  if (end >= recentFrom && start <= lastDay) {
    const from = start < recentFrom ? recentFrom : start
    const to = end > lastDay ? lastDay : end
    requests.push(hourlyWind(FORECAST, latitude, longitude, from, to))
  }
  const days = (await Promise.all(requests)).flat()
  return new Map(days.filter((d) => d.date >= start && d.date <= end).map((d) => [d.date, d]))
}

/** Today's date in the browser's time zone. */
export const localToday = () => new Intl.DateTimeFormat('en-CA').format(new Date())
