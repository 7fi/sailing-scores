/**
 * Store the wind of past regattas, from Open-Meteo's archive, for the stats on sailors' profiles.
 *
 *   npm run db:wind                     every past regatta whose wind isn't stored yet, newest first
 *   npm run db:wind -- --season f25     only these seasons' (repeatable)
 *   npm run db:wind -- --dry-run        say how much there is to fetch, fetch nothing
 *
 * It asks for up to two weeks at one place at a time, which counts as one request, and makes about four a second.
 * All of it is about 3,600 requests and takes about 20 minutes, once. Everything is saved as it comes, so it can be
 * stopped (Ctrl+C) and run again. The sync stores the wind of new regattas by itself.
 *
 * Open-Meteo is free for non-commercial use up to 5,000 requests an hour and 10,000 a day. If it says that's
 * reached, this stops and says when to go on. Its data is CC BY 4.0.
 */
import 'dotenv/config'
import mysql from 'mysql2/promise'
import { todayIn } from '../../../shared/utils/weekend'
import { dbConfigFromEnv, describeDb, poolOptions } from '../config'
import { TooManyRequests, fetchWind } from './fetchWind'
import { missingWind, saveWind } from './store'

const args = process.argv.slice(2)
const seasons = args.flatMap((a, i) => (a === '--season' && args[i + 1] ? [args[i + 1]!] : []))
const today = todayIn(process.env.NUXT_TIMEZONE || 'America/New_York')

/** The least time from one request to the next. */
const PACE_MS = 250
const MINUTE_MS = 61_000
/** Failures in a row before giving up: it's down, or we're offline. */
const MOST_FAILURES = 5
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

let stopped = false
process.on('SIGINT', () => {
  if (stopped) process.exit(130)
  stopped = true
  console.log('Stopping. Run it again to go on from here.')
})

async function main() {
  const db = dbConfigFromEnv()
  console.log(`Database: ${describeDb(db)}`)
  const conn = await mysql.createConnection(poolOptions(db))
  try {
    const windows = await missingWind(conn, { today, seasons })
    const count = windows.reduce((n, w) => n + w.days.length, 0)
    console.log(`${count} regatta days to fetch, in ${windows.length} requests (about ${Math.ceil((windows.length * PACE_MS) / 60_000)} minutes or a little more)`)
    if (args.includes('--dry-run')) return

    let [done, stored, failedInARow, failed] = [0, 0, 0, 0]
    for (let i = 0; i < windows.length && !stopped; ) {
      const next = wait(PACE_MS)
      const w = windows[i]!
      try {
        const wind = await fetchWind(w, today)
        await saveWind(conn, w, wind)
        stored += wind.length
        failedInARow = 0
        i++
      } catch (err) {
        if (err instanceof TooManyRequests) {
          if (!err.minutely) {
            console.log(`Open-Meteo: ${err.message} Everything so far is saved: run this again later to go on.`)
            process.exitCode = 1
            break
          }
          await wait(MINUTE_MS)
          continue
        }
        console.error(`${w.latitude}, ${w.longitude}, ${w.start} to ${w.end}: ${err instanceof Error ? err.message.slice(0, 200) : err}`)
        failed++
        i++
        if (++failedInARow >= MOST_FAILURES) {
          console.error('Giving up for now. Run it again to go on.')
          process.exitCode = 1
          break
        }
      }
      if (++done % 200 === 0) console.log(`${done}/${windows.length}`)
      await next
    }
    console.log(`${stored} regatta days stored${failed ? `, ${failed} requests failed: run it again for those` : ''}`)
    if (failed) process.exitCode = 1
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message.slice(0, 500)}` : err)
  process.exit(1)
})
