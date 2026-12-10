import { describe, expect, it } from 'vitest'
import { dbConfigFromEnv, dbConfigFromUrl, describeDb, poolOptions, usesTls } from './config'

describe('dbConfigFromUrl', () => {
  it('parses a Railway-style public URL', () => {
    expect(dbConfigFromUrl('mysql://root:s3cr%40t@shuttle.proxy.rlwy.net:41234/railway')).toEqual({
      host: 'shuttle.proxy.rlwy.net',
      port: 41234,
      user: 'root',
      password: 's3cr@t',
      database: 'railway',
      ssl: undefined,
    })
  })

  it('defaults the port to 3306', () => {
    expect(dbConfigFromUrl('mysql://u:p@db.example.com/app').port).toBe(3306)
  })

  it('rejects malformed URLs', () => {
    expect(() => dbConfigFromUrl('not a url')).toThrow(/valid URL/)
    expect(() => dbConfigFromUrl('postgres://u:p@h:5432/db')).toThrow(/mysql:/)
    expect(() => dbConfigFromUrl('mysql://u:p@h:3306/')).toThrow(/mysql:/)
  })
})

describe('dbConfigFromEnv', () => {
  it('prefers DATABASE_URL over NUXT_DB_*', () => {
    const db = dbConfigFromEnv({ DATABASE_URL: 'mysql://root:pw@remote:1/railway', NUXT_DB_HOST: '127.0.0.1' })
    expect(describeDb(db)).toBe('root@remote:1/railway (TLS)')
  })

  it('falls back to NUXT_DB_* and local defaults', () => {
    expect(describeDb(dbConfigFromEnv({ NUXT_DB_PORT: '3307' }))).toBe('sailing@127.0.0.1:3307/sailing_scores')
  })
})

describe('usesTls', () => {
  const base = { port: 3306, user: 'u', password: 'p', database: 'd' }
  it('is on for remote hosts and off for this machine by default', () => {
    expect(usesTls({ ...base, host: 'nozomi.proxy.rlwy.net' })).toBe(true)
    expect(usesTls({ ...base, host: 'mysql.railway.internal', ssl: '' })).toBe(true)
    expect(usesTls({ ...base, host: '127.0.0.1' })).toBe(false)
    expect(usesTls({ ...base, host: 'localhost' })).toBe(false)
  })

  it('can be forced either way', () => {
    expect(usesTls({ ...base, host: '127.0.0.1', ssl: 'true' })).toBe(true)
    expect(usesTls({ ...base, host: 'db.example.com', ssl: false })).toBe(false)
    expect(usesTls(dbConfigFromUrl('mysql://u:p@db.example.com/d?ssl=false'))).toBe(false)
  })

  it('adds an ssl option to the pool only when on', () => {
    expect(poolOptions({ ...base, host: 'db.example.com' }).ssl).toEqual({ rejectUnauthorized: false })
    expect(poolOptions({ ...base, host: '127.0.0.1' }).ssl).toBeUndefined()
  })
})
