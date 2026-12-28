import mysql from 'mysql2/promise'
import { poolOptions } from '../db/config'
import { retryDeadlocks } from './retryDeadlocks'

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

/** Run one INSERT/UPDATE/DELETE that needs no transaction. */
export async function exec(sql: string, params: unknown[] = []): Promise<mysql.ResultSetHeader> {
  const [result] = await getPool().query(sql, params)
  return result as mysql.ResultSetHeader
}

export type Conn = mysql.PoolConnection

/** `query` on a transaction's connection. */
export async function connQuery<T>(conn: Conn, sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await conn.query(sql, params)
  return rows as T[]
}

/** Run an INSERT/UPDATE/DELETE on a transaction's connection. */
export async function connExec(conn: Conn, sql: string, params: unknown[] = []): Promise<mysql.ResultSetHeader> {
  const [result] = await conn.query(sql, params)
  return result as mysql.ResultSetHeader
}

/**
 * Run `fn` in a transaction. When two transactions wait for each other's locks, which happens even
 * between different regattas, MySQL rolls one of them back and that one runs again. So `fn` may run
 * more than once, and may only change things through `conn`.
 */
export function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  return retryDeadlocks(() => runTransaction(fn))
}

async function runTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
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
