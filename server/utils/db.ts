import mysql from 'mysql2/promise'
import { poolOptions } from '../db/config'

let pool: mysql.Pool | undefined

export function getPool(): mysql.Pool {
  if (!pool) pool = mysql.createPool(poolOptions(useRuntimeConfig().db))
  return pool
}

/** Run a parameterized statement. Always pass values through `params`, never interpolate. */
export async function query<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await getPool().query(sql, params)
  return rows as T[]
}

export async function queryOne<T>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await query<T>(sql, params))[0]
}

export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection()
  try {
    await conn.beginTransaction()
    const result = await fn(conn)
    await conn.commit()
    return result
  } catch (err) {
    await conn.rollback()
    throw err
  } finally {
    conn.release()
  }
}
