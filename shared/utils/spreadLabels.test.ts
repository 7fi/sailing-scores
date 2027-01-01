import { describe, expect, it } from 'vitest'
import { spreadLabels } from './spreadLabels'

const spread = (targets: number[], top = 0, bottom = 100) => spreadLabels(targets.map((target) => ({ target })), 10, top, bottom).map((l) => l.at)

describe('spreadLabels', () => {
  it('leaves labels with room where they are', () => {
    expect(spread([0, 10, 50, 100])).toEqual([0, 10, 50, 100])
    expect(spread([])).toEqual([])
  })
  it('spreads crowded ones around their middle', () => {
    expect(spread([50, 50, 50])).toEqual([40, 50, 60])
    // Two groups that run into each other become one.
    expect(spread([40, 40, 52, 52])).toEqual([31, 41, 51, 61])
  })
  it('stays between the top and the bottom', () => {
    expect(spread([0, 1, 2])).toEqual([0, 10, 20])
    expect(spread([98, 99, 100])).toEqual([80, 90, 100])
  })
})
