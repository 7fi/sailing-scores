import type { PoolOptions } from 'mysql2/promise'

export interface DbConfig {
  host: string
  port: number
  user: string
  password: string
  database: string
  /** true / false, or empty for automatic: TLS for any host that isn't this machine. */
  ssl?: boolean | string
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])

/**
 * Whether to connect over TLS. MySQL 8's default login method (caching_sha2_password) needs TLS,
 * or an RSA key fetched over the open connection (refused by mysql2, since it can be spoofed),
 * whenever the server hasn't cached the user's password, e.g. after every restart. Hosted
 * databases are also reached over networks we don't control, so TLS is on for any non-local host.
 */
export function usesTls(db: DbConfig): boolean {
  const v = typeof db.ssl === 'string' ? db.ssl.trim().toLowerCase() : db.ssl
  if (v === true || v === 'true' || v === '1') return true
  if (v === false || v === 'false' || v === '0') return false
  return !LOCAL_HOSTS.has(db.host)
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
    // Encrypted, but the certificate isn't verified: MySQL servers (Railway's included) generate
    // self-signed certificates, so there is no CA to check against.
    ...(usesTls(db) ? { ssl: { rejectUnauthorized: false } } : {}),
  }
}

/**
 * For CLI scripts (migrate, seed), which run outside Nuxt and read .env directly.
 * DATABASE_URL (e.g. Railway's MYSQL_PUBLIC_URL) wins over the separate NUXT_DB_* variables.
 */
export function dbConfigFromEnv(env: Record<string, string | undefined> = process.env): DbConfig {
  if (env.DATABASE_URL) return dbConfigFromUrl(env.DATABASE_URL)
  return {
    host: env.NUXT_DB_HOST ?? '127.0.0.1',
    port: Number(env.NUXT_DB_PORT ?? 3306),
    user: env.NUXT_DB_USER ?? 'sailing',
    password: env.NUXT_DB_PASSWORD ?? 'sailing',
    database: env.NUXT_DB_DATABASE ?? 'sailing_scores',
    ssl: env.NUXT_DB_SSL,
  }
}

/** Parse mysql://user:password@host:port/database, optionally with ?ssl=true|false. */
export function dbConfigFromUrl(raw: string): DbConfig {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new Error('DATABASE_URL is not a valid URL (expected mysql://user:password@host:port/database)')
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''))
  if (url.protocol !== 'mysql:' || !url.hostname || !database) {
    throw new Error('DATABASE_URL must look like mysql://user:password@host:port/database')
  }
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    ssl: url.searchParams.get('ssl') ?? undefined,
  }
}

/** "root@host:port/db" (no password), so scripts can say where they are about to write. */
export const describeDb = (db: DbConfig) =>
  `${db.user}@${db.host}:${db.port}/${db.database}${usesTls(db) ? ' (TLS)' : ''}`
