/** Past regattas' wind in the database: what's missing, and saving it. Used by `npm run db:wind` and the sync. */
import type mysql from 'mysql2/promise'
import type { WindSummary } from '../../../shared/utils/wind'
import { addDays } from '../../../shared/utils/weekend'
import { fetchWind } from './fetchWind'
import { dayKey, windWindows, type Place, type RaceDays, type WindWindow } from './plan'

/** Days at the venues of regattas that are over and whose wind isn't stored, of these seasons or since a day. */
export async function missingWind(
  conn: mysql.Connection,
  { today, since, seasons = [] }: { today: string; since?: string; seasons?: string[] },
): Promise<WindWindow[]> {
  const [regattas] = await conn.query<(mysql.RowDataPacket & RaceDays)[]>(
    `SELECT v.latitude, v.longitude, r.start_date AS start, r.end_date AS end
       FROM regattas r JOIN venues v ON v.id = r.venue_id ${seasons.length ? 'JOIN seasons s ON s.id = r.season_id AND s.slug IN (?)' : ''}
      WHERE v.latitude IS NOT NULL AND v.longitude IS NOT NULL AND r.end_date < ? ${since ? 'AND r.start_date >= ?' : ''}`,
    [...(seasons.length ? [seasons] : []), today, ...(since ? [since] : [])],
  )
  if (!regattas.length) return []
  const first = regattas.reduce((a, r) => (r.start < a ? r.start : a), today)
  const [stored] = await conn.query<(mysql.RowDataPacket & Place & { day: string })[]>('SELECT latitude, longitude, day FROM wind_days WHERE day >= ?', [first])
  return windWindows(regattas, new Set(stored.map((s) => dayKey(s, s.day))))
}

export async function saveWind(conn: mysql.Connection, place: Place, days: WindSummary[]) {
  if (!days.length) return
  await conn.query(
    `INSERT INTO wind_days (latitude, longitude, day, low, high, average, gust, direction) VALUES ? AS new
     ON DUPLICATE KEY UPDATE low = new.low, high = new.high, average = new.average, gust = new.gust, direction = new.direction, fetched_at = CURRENT_TIMESTAMP`,
    [days.map((d) => [place.latitude, place.longitude, d.date, d.min, d.max, d.average, d.gust, d.direction])],
  )
}

/** How far back the sync looks for regattas that just finished, and how many requests it makes for them in one run. */
const RECENT_DAYS = 14
const MOST_REQUESTS = 40

/**
 * The sync's part: the wind of regattas that finished in the last two weeks. Usually there's nothing to do. What
 * fails is tried again on the next run, and says so without failing the sync: results matter more than wind.
 */
export async function windOfNewRegattas(conn: mysql.Connection, today: string, log: (line: string) => void) {
  try {
    const windows = (await missingWind(conn, { today, since: addDays(today, -RECENT_DAYS) })).slice(0, MOST_REQUESTS)
    let days = 0
    for (const w of windows) {
      const wind = await fetchWind(w, today)
      await saveWind(conn, w, wind)
      days += wind.length
    }
    if (days) log(`Wind: ${days} regatta days stored`)
  } catch (err) {
    log(`Wind: ${err instanceof Error ? err.message.slice(0, 200) : err}. It will be tried again.`)
  }
}
