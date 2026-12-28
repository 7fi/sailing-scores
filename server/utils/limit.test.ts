import { expect, it } from 'vitest'
import { createLimit } from './limit'

it('allows so many in a window, for each key', () => {
  let now = 0
  const limit = createLimit(2, 100, () => now)
  expect([limit.take('ann'), limit.take('ann'), limit.take('ann'), limit.take('bo')]).toEqual([true, true, false, true])
  now = 99
  expect(limit.take('ann')).toBe(false)
  now = 101
  expect([limit.take('ann'), limit.take('ann'), limit.take('ann')]).toEqual([true, true, false])
})
