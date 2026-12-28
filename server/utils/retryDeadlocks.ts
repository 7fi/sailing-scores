const TRIES = 6

const isDeadlock = (err: unknown) => (err as { code?: string } | null)?.code === 'ER_LOCK_DEADLOCK'

/** Run a transaction again if MySQL rolled it back to end a deadlock, after a short random wait so the same ones don't meet again. */
export async function retryDeadlocks<T>(run: () => Promise<T>, waitMs = 20): Promise<T> {
  for (let tried = 1; ; tried++) {
    try {
      return await run()
    } catch (err) {
      if (!isDeadlock(err) || tried === TRIES) throw err
      await new Promise((resolve) => setTimeout(resolve, Math.random() * waitMs * tried))
    }
  }
}
