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

/**
 * `together`, with writes that can wait. Those given to `later` go in the same round trip as the next
 * `run`, ahead of its statements, so everything still happens in the order it was given.
 */
export interface Batch {
  run: Runner
  later: (...statements: Statement[]) => void
}

export const batch = (conn: Pick<mysql.Connection, 'query' | 'format'>): Batch => batchOver(together(conn))

export function batchOver(send: Runner): Batch {
  let waiting: Statement[] = []
  return {
    later: (...statements) => void waiting.push(...statements),
    run: async (statements) => {
      const before = waiting
      waiting = []
      return (await send([...before, ...statements])).slice(before.length)
    },
  }
}

/** For IN (?), which can't be empty: IN (NULL) matches nothing. */
export const list = <T>(values: T[]): (T | null)[] => (values.length ? values : [null])
