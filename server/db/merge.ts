/**
 * Merge sailor records that are one person (see mergeSailors.ts). Undo a merge at /admin/sailors.
 *   npm run db:merge                       every pair in knownDuplicates.ts that isn't merged yet
 *   npm run db:merge -- DUPLICATE KEEP     one pair, each by slug or techscore key
 *   npm run db:merge -- --dry-run          say what would be merged, change nothing
 * Connects with DATABASE_URL if set, otherwise the NUXT_DB_* variables.
 */
import 'dotenv/config'
import mysql from 'mysql2/promise'
import { dbConfigFromEnv, describeDb, poolOptions } from './config'
import { KNOWN_DUPLICATES } from './knownDuplicates'
import { mergeByKey } from './mergeByKey'

async function main() {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const names = args.filter((a) => !a.startsWith('--'))
  if (names.length !== 0 && names.length !== 2) throw new Error('Usage: npm run db:merge -- [DUPLICATE KEEP] [--dry-run]')
  const pairs = names.length ? [{ from: names[0]!, into: names[1]! }] : Object.entries(KNOWN_DUPLICATES).map(([from, into]) => ({ from, into }))

  const db = dbConfigFromEnv()
  console.log(`Database: ${describeDb(db)}`)
  const conn = await mysql.createConnection(poolOptions(db))
  try {
    const n = await mergeByKey(conn, pairs, { dryRun, log: console.log })
    console.log(`${n.merged} ${dryRun ? 'would be merged' : 'merged'}, ${n.already} already merged, ${n.missing} not here, ${n.refused} refused`)
    if (n.refused) process.exitCode = 1
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
