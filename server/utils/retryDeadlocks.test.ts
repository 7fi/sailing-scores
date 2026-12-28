import { expect, it, vi } from 'vitest'
import { retryDeadlocks } from './retryDeadlocks'

const deadlock = Object.assign(new Error('Deadlock found'), { code: 'ER_LOCK_DEADLOCK' })

it('runs again after a deadlock', async () => {
  const run = vi.fn().mockRejectedValueOnce(deadlock).mockRejectedValueOnce(deadlock).mockResolvedValue('saved')
  expect(await retryDeadlocks(run, 0)).toBe('saved')
  expect(run).toHaveBeenCalledTimes(3)
})

it('gives up when it keeps happening', async () => {
  const run = vi.fn().mockRejectedValue(deadlock)
  await expect(retryDeadlocks(run, 0)).rejects.toBe(deadlock)
  expect(run).toHaveBeenCalledTimes(6)
})

it('does not repeat any other error', async () => {
  const run = vi.fn().mockRejectedValue(new Error('Places must be 1 to 6.'))
  await expect(retryDeadlocks(run, 0)).rejects.toThrow('Places')
  expect(run).toHaveBeenCalledTimes(1)
})
