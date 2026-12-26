/** Runs at most `limit` jobs at a time; the rest wait their turn. */
export function limiter(limit: number) {
  let running = 0
  const waiting: (() => void)[] = []
  return async <T>(job: () => Promise<T>): Promise<T> => {
    // A finished job hands its place straight to the next one waiting.
    if (running < limit) running++
    else await new Promise<void>((resolve) => waiting.push(resolve))
    try {
      return await job()
    } finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}

/**
 * Runs `job` on every item and gives the results in the items' order. It works up to `ahead` items
 * ahead of the one being read, so a slow reader doesn't leave everything in memory.
 */
export async function* inOrder<T, R>(
  items: T[],
  ahead: number,
  job: (item: T) => Promise<R>,
): AsyncGenerator<[item: T, result: PromiseSettledResult<R>]> {
  const started: Promise<PromiseSettledResult<R>>[] = []
  let next = 0
  for (const item of items) {
    while (next < items.length && started.length < ahead) started.push(Promise.allSettled([job(items[next++]!)]).then(([r]) => r!))
    yield [item, await started.shift()!]
  }
}
