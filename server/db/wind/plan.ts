/** Which days' wind to ask for, in as few requests as Open-Meteo counts as one each. */
import { addDays } from '../../../shared/utils/weekend'

export interface Place {
  latitude: number
  longitude: number
}

/** Someone's race days at a place: a regatta. */
export interface RaceDays extends Place {
  start: string
  end: string
}

/** Days in a row to ask for, with the ones wanted. */
export interface WindWindow extends Place {
  start: string
  end: string
  days: string[]
}

/** Open-Meteo counts up to two weeks at one place as one request. */
const WINDOW_DAYS = 14
/** Longer than any real regatta. One with a typo in its dates shouldn't ask for years. */
const LONGEST_REGATTA = 14

export const dayKey = (p: Place, day: string) => `${p.latitude.toFixed(5)} ${p.longitude.toFixed(5)} ${day}`

/** The days of these regattas that aren't in `have` (dayKey), put together into windows of up to two weeks. Newest first. */
export function windWindows(regattas: RaceDays[], have: Set<string>): WindWindow[] {
  const places = new Map<string, { place: Place; days: Set<string> }>()
  for (const r of regattas) {
    const key = dayKey(r, '')
    const at = places.get(key) ?? { place: { latitude: r.latitude, longitude: r.longitude }, days: new Set<string>() }
    for (let d = r.start, n = 0; d <= r.end && n < LONGEST_REGATTA; d = addDays(d, 1), n++) if (!have.has(dayKey(r, d))) at.days.add(d)
    places.set(key, at)
  }
  const windows: WindWindow[] = []
  for (const { place, days } of places.values()) {
    let open: WindWindow | undefined
    for (const day of [...days].sort().reverse()) {
      if (open && day > addDays(open.end, -WINDOW_DAYS)) {
        open.start = day
        open.days.push(day)
      } else windows.push((open = { ...place, start: day, end: day, days: [day] }))
    }
  }
  return windows.sort((a, b) => b.end.localeCompare(a.end))
}
