/**
 * Turning Open-Meteo's hourly data into what a sailor reads: wind over the racing day,
 * in knots, with the direction it blows from.
 */

/** Hours counted as racing time, local to the venue: 10:00 through 16:00. */
export const SAILING_HOURS = { from: 10, to: 16 } as const

const POINTS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW']

/** 225 → "SW" (the direction the wind blows from). */
export const compass = (degrees: number) => POINTS[Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16]!

/** Average direction, weighted by wind speed so a few light puffs don't swing it. Null if there's no wind. */
export function meanDirection(directions: number[], speeds: number[]): number | null {
  let x = 0
  let y = 0
  directions.forEach((d, i) => {
    const w = speeds[i] ?? 1
    x += Math.cos((d * Math.PI) / 180) * w
    y += Math.sin((d * Math.PI) / 180) * w
  })
  if (Math.hypot(x, y) < 1e-6) return null
  return (((Math.atan2(y, x) * 180) / Math.PI) % 360 + 360) % 360
}

export interface HourlyWind {
  /** Local times, "2026-12-12T10:00". */
  time: string[]
  wind_speed_10m: (number | null)[]
  wind_gusts_10m?: (number | null)[]
  wind_direction_10m: (number | null)[]
}

export interface WindSummary {
  date: string
  /** Lightest and strongest hourly wind during sailing hours, knots. */
  min: number
  max: number
  /** Over those hours, to a tenth of a knot. */
  average: number
  gust: number | null
  /** Where it mostly blew from, e.g. "SW". */
  direction: string | null
}

/** One summary per day with data in sailing hours. */
export function summarizeDays(hourly: HourlyWind): WindSummary[] {
  const days = new Map<string, { speeds: number[]; gusts: number[]; dirs: number[]; dirSpeeds: number[] }>()
  hourly.time.forEach((t, i) => {
    const hour = Number(t.slice(11, 13))
    const speed = hourly.wind_speed_10m[i]
    if (hour < SAILING_HOURS.from || hour > SAILING_HOURS.to || speed == null) return
    const date = t.slice(0, 10)
    const day = days.get(date) ?? { speeds: [], gusts: [], dirs: [], dirSpeeds: [] }
    day.speeds.push(speed)
    const gust = hourly.wind_gusts_10m?.[i]
    if (gust != null) day.gusts.push(gust)
    const dir = hourly.wind_direction_10m[i]
    if (dir != null) {
      day.dirs.push(dir)
      day.dirSpeeds.push(speed)
    }
    days.set(date, day)
  })
  return [...days].map(([date, d]) => {
    const dir = meanDirection(d.dirs, d.dirSpeeds)
    return {
      date,
      min: Math.round(Math.min(...d.speeds)),
      max: Math.round(Math.max(...d.speeds)),
      average: Math.round((d.speeds.reduce((sum, x) => sum + x, 0) / d.speeds.length) * 10) / 10,
      gust: d.gusts.length ? Math.round(Math.max(...d.gusts)) : null,
      direction: dir == null ? null : compass(dir),
    }
  })
}

/** "8–12 kt SW, gusts 18" */
export function windText(s: Pick<WindSummary, 'min' | 'max' | 'gust' | 'direction'>): string {
  const speed = s.min === s.max ? `${s.max} kt` : `${s.min}–${s.max} kt`
  const gust = s.gust != null && s.gust > s.max + 2 ? `, gusts ${s.gust}` : ''
  return `${speed}${s.direction ? ` ${s.direction}` : ''}${gust}`
}

/** WMO weather codes, as Open-Meteo reports them. */
export function weatherLabel(code: number | null | undefined): string {
  if (code == null) return ''
  if (code === 0) return 'Clear'
  if (code <= 2) return 'Partly cloudy'
  if (code === 3) return 'Overcast'
  if (code <= 48) return 'Fog'
  if (code <= 57) return 'Drizzle'
  if (code <= 67) return 'Rain'
  if (code <= 77) return 'Snow'
  if (code <= 82) return 'Showers'
  if (code <= 86) return 'Snow showers'
  return 'Thunderstorms'
}
