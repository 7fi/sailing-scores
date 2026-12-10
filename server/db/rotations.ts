/**
 * Give every regatta that has teams but no rotation a made-up one (techscore's rotations aren't
 * imported). Safe to re-run: regattas that already have a rotation are left alone.
 *   npm run db:rotations
 * Connects with DATABASE_URL if set, otherwise the NUXT_DB_* variables.
 */
import 'dotenv/config'
import mysql from 'mysql2/promise'
import { dbConfigFromEnv, describeDb, poolOptions } from './config'
import { fillRotations } from './fakeRotations'

async function main() {
  const db = dbConfigFromEnv()
  console.log(`Database: ${describeDb(db)}`)
  const conn = await mysql.createConnection(poolOptions(db))
  try {
    const started = Date.now()
    const count = await fillRotations(conn, console.log)
    console.log(`Added rotations to ${count} regattas (${((Date.now() - started) / 1000).toFixed(0)} s)`)
  } catch (err) {
    await conn.rollback().catch(() => {})
    throw err
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? `${err.name}: ${err.message.slice(0, 500)}` : err)
  process.exit(1)
})
