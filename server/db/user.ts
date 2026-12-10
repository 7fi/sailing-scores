/**
 * Grant roles to an existing account (sign up in the app first).
 *   npm run db:user -- admin someone@example.com            make a site admin
 *   npm run db:user -- admin someone@example.com --revoke   remove site admin
 *   npm run db:user -- manager someone@example.com TEAM-SLUG [coach|captain|manager]
 *   npm run db:user -- list                                 admins and team managers
 * Connects with DATABASE_URL if set, otherwise the NUXT_DB_* variables.
 */
import 'dotenv/config'
import mysql from 'mysql2/promise'
import { dbConfigFromEnv, describeDb, poolOptions } from './config'

const USAGE = `Usage:
  npm run db:user -- admin EMAIL [--revoke]
  npm run db:user -- manager EMAIL TEAM-SLUG [coach|captain|manager]
  npm run db:user -- list`

async function main() {
  const [command, email, ...rest] = process.argv.slice(2).filter((a) => a !== '--')
  if (!command || (command !== 'list' && !email)) throw new Error(USAGE)

  const db = dbConfigFromEnv()
  console.log(`Database: ${describeDb(db)}`)
  const conn = await mysql.createConnection(poolOptions(db))
  try {
    const userId = async () => {
      const [rows] = await conn.query<mysql.RowDataPacket[]>('SELECT id FROM `user` WHERE email = ?', [email!.toLowerCase()])
      if (!rows[0]) throw new Error(`No account uses ${email}. Sign up in the app first.`)
      return rows[0].id as string
    }

    if (command === 'admin') {
      const id = await userId()
      if (rest.includes('--revoke')) {
        await conn.query('DELETE FROM site_admins WHERE user_id = ?', [id])
        console.log(`${email} is no longer a site admin`)
      } else {
        await conn.query('INSERT IGNORE INTO site_admins (user_id) VALUES (?)', [id])
        console.log(`${email} is a site admin`)
      }
    } else if (command === 'manager') {
      const [slug, role = 'manager'] = rest
      if (!slug || !['coach', 'captain', 'manager'].includes(role)) throw new Error(USAGE)
      const id = await userId()
      const [teams] = await conn.query<mysql.RowDataPacket[]>('SELECT id, school_name FROM teams WHERE slug = ?', [slug])
      if (!teams[0]) throw new Error(`No team with slug ${slug}`)
      await conn.query(
        'INSERT INTO team_managers (team_id, user_id, role) VALUES (?, ?, ?) AS new ON DUPLICATE KEY UPDATE role = new.role',
        [teams[0].id, id, role],
      )
      console.log(`${email} manages ${teams[0].school_name} (${role})`)
    } else if (command === 'list') {
      const [admins] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT u.email FROM site_admins a JOIN `user` u ON u.id = a.user_id ORDER BY u.email',
      )
      const [managers] = await conn.query<mysql.RowDataPacket[]>(
        `SELECT u.email, t.slug, m.role FROM team_managers m
           JOIN \`user\` u ON u.id = m.user_id JOIN teams t ON t.id = m.team_id
          ORDER BY u.email, t.slug`,
      )
      console.log('Site admins:', admins.length ? '' : 'none')
      for (const a of admins) console.log(`  ${a.email}`)
      console.log('Team managers:', managers.length ? '' : 'none')
      for (const m of managers) console.log(`  ${m.email}  ${m.slug}  ${m.role}`)
    } else {
      throw new Error(USAGE)
    }
  } finally {
    await conn.end()
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
