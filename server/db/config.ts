import type { PoolOptions } from 'mysql2/promise'

export interface DbConfig {
  host: string
  port: number
  user: string
  password: string
  database: string
}

/** Connection options shared by the Nuxt server and the CLI scripts. */
export function poolOptions(db: DbConfig): PoolOptions {
  return {
    host: db.host,
    port: Number(db.port),
    user: db.user,
    password: db.password,
    database: db.database,
    connectionLimit: 10,
    // DECIMAL columns come back as numbers. DATE columns come back as 'YYYY-MM-DD' strings;
    // DATETIME/TIMESTAMP stay Date objects (Better Auth compares session expiry against them).
    decimalNumbers: true,
    dateStrings: ['DATE'],
    timezone: 'Z',
    charset: 'utf8mb4',
  }
}

/** For CLI scripts (migrate, seed), which run outside Nuxt and read .env directly. */
export function dbConfigFromEnv(): DbConfig {
  const env = process.env
  return {
    host: env.NUXT_DB_HOST ?? '127.0.0.1',
    port: Number(env.NUXT_DB_PORT ?? 3306),
    user: env.NUXT_DB_USER ?? 'sailing',
    password: env.NUXT_DB_PASSWORD ?? 'sailing',
    database: env.NUXT_DB_DATABASE ?? 'sailing_scores',
  }
}
