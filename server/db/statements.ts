import type mysql from 'mysql2/promise'

/** SQL and its parameters. */
export type Statement = [sql: string, params?: unknown[]]

/** Runs statements in order and gives each one's result: rows for a SELECT, a ResultSetHeader for a write. */
export type Runner = (statements: Statement[]) => Promise<unknown[]>

/** One round trip per statement, on any connection. */
export const oneByOne = (conn: Pick<mysql.Connection, 'query'>): Runner => async (statements) => {
  const results: unknown[] = []
  for (const [sql, params] of statements) results.push((await conn.query(sql, params))[0])
  return results
}

/**
 * All statements in one round trip, for scripts far from the database, where the trip takes longer
 * than the query. The connection needs `multipleStatements`. MySQL stops at the first that fails.
 */
export const together = (conn: Pick<mysql.Connection, 'query' | 'format'>): Runner => async (statements) => {
  if (!statements.length) return []
  const [results] = await conn.query(statements.map(([sql, params]) => conn.format(sql, params ?? [])).join(';\n'))
  return statements.length === 1 ? [results] : (results as unknown[])
}
