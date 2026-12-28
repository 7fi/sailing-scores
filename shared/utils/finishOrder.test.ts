import { describe, expect, it } from 'vitest'
import { lastPlace, moveFinish, takeOutFinish } from './finishOrder'

describe('moveFinish', () => {
  it('moves a boat ahead of others, who each drop one', () => {
    expect(moveFinish([1, 2, 3, 4], 3, 2)).toEqual([1, 3, 4, 2])
  })
  it('moves a boat back, and the ones it was ahead of move up', () => {
    expect(moveFinish([1, 2, 3, 4], 0, 3)).toEqual([3, 1, 2, 4])
  })
  it('makes room for a boat that was missed', () => {
    expect(moveFinish([1, 2, 3, null], 3, 2)).toEqual([1, 3, 4, 2])
  })
  it('moves nobody past a free place', () => {
    expect(moveFinish([1, 2, 5, 6, null], 4, 2)).toEqual([1, 3, 5, 6, 2])
    expect(moveFinish([1, 2, 5, 6], 3, 5)).toEqual([1, 2, 6, 5])
    expect(moveFinish([1, 2, 4], 0, 3)).toEqual([3, 2, 4])
  })
  it('leaves the rest alone when the place is free or its own', () => {
    expect(moveFinish([1, null, 2], 1, 3)).toEqual([1, 3, 2])
    expect(moveFinish([1, 2, 3], 1, 2)).toEqual([1, 2, 3])
  })
})

describe('takeOutFinish', () => {
  it('moves up everyone behind', () => {
    expect(takeOutFinish([1, 2, 3, null], 1)).toEqual([1, null, 2, null])
  })
  it('does nothing for a boat without a place', () => {
    expect(takeOutFinish([1, null, 2], 1)).toEqual([1, null, 2])
  })
})

it('lastPlace is 0 before anyone finishes', () => {
  expect(lastPlace([null, null])).toBe(0)
  expect(lastPlace([null, 4, 2])).toBe(4)
})
