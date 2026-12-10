/**
 * Apply server/db/migrations/*.sql in filename order.
 * Applied files are recorded in schema_migrations.
 *   npm run db:migrate           apply pending migrations
 *   npm run db:migrate -- --reset  drop every table first (local dev only)
 * Connects with DATABASE_URL if set, otherwise the NUXT_DB_* variables.
 */
import 'dotenv/config'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import mysql from 'mysql2/promise'
import { dbConfigFromEnv, describeDb, poolOptions } from './config'

const dir = join(import.meta.dirname, 'migrations')

async function main() {
  const db = dbConfigFromEnv()
  console.log(`Database: ${describeDb(db)}`)
  const conn = await mysql.createConnection({ ...poolOptions(db), multipleStatements: true })
  try {
    if (process.argv.includes('--reset')) {
      const [tables] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE()',
      )
      await conn.query('SET FOREIGN_KEY_CHECKS = 0')
      for (const t of tables) await conn.query('DROP TABLE ??', [t.name])
      await conn.query('SET FOREIGN_KEY_CHECKS = 1')
      console.log(`Dropped ${tables.length} tables`)
    }

    await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(255) NOT NULL PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`)
    const [rows] = await conn.query<mysql.RowDataPacket[]>('SELECT name FROM schema_migrations')
    const applied = new Set(rows.map((r) => r.name as string))

    const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()
    let count = 0
    for (const file of files) {
      if (applied.has(file)) continue
      // MySQL DDL auto-commits, so a failed file can leave partial tables; fix forward or --reset in dev.
      await conn.query(await readFile(join(dir, file), 'utf8'))
      await conn.query('INSERT INTO schema_migrations (name) VALUES (?)', [file])
      console.log(`Applied ${file}`)
      count++
    }
    console.log(count ? `${count} migration(s) applied` : 'Database is up to date')
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
