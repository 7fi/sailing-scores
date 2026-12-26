import { describe, expect, it } from 'vitest'
import { inOrder, limiter } from './parallel'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('limiter', () => {
  it('never runs more than the limit at once, and frees the place of a job that fails', async () => {
    const slot = limiter(3)
    let running = 0
    let most = 0
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        slot(async () => {
          most = Math.max(most, ++running)
          await wait(1)
          running--
          if (i % 4 === 0) throw new Error('no')
          return i
        }),
      ),
    )
    expect(most).toBe(3)
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(15)
  })
})

describe('inOrder', () => {
  it('gives results in order whatever finishes first, with failures in their place', async () => {
    const seen: unknown[] = []
    for await (const [item, r] of inOrder([5, 1, 3, 0], 4, async (ms) => {
      await wait(ms)
      if (ms === 3) throw new Error('no')
      return ms * 2
    })) {
      seen.push([item, r.status === 'fulfilled' ? r.value : 'failed'])
    }
    expect(seen).toEqual([[5, 10], [1, 2], [3, 'failed'], [0, 0]])
  })

  it('starts no more than `ahead` items before the reader catches up', async () => {
    let started = 0
    const most: number[] = []
    let read = 0
    for await (const _ of inOrder(Array.from({ length: 10 }, (_, i) => i), 3, async () => void started++)) {
      most.push(started - read++)
      await wait(1)
    }
    expect(Math.max(...most)).toBe(3)
    expect(started).toBe(10)
  })
})
