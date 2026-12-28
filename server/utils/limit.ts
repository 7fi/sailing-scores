/**
 * How often something may happen for one key, e.g. emails to one account. Counted in this server's memory,
 * which is enough because the site runs as one instance (see Team hub in the README).
 */
export function createLimit(max: number, windowMs: number, now: () => number = Date.now) {
  const times = new Map<string, number[]>()
  const recent = (key: string) => (times.get(key) ?? []).filter((t) => t > now() - windowMs)
  return {
    /** Count one more, unless there have been `max` already. */
    take(key: string): boolean {
      for (const k of times.keys()) if (!recent(k).length) times.delete(k)
      const list = recent(key)
      if (list.length >= max) return false
      times.set(key, [...list, now()])
      return true
    },
  }
}
