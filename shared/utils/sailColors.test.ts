import { describe, expect, it } from 'vitest'
import { nextSails, sailRanges, sailsByColor, typedSails } from './sailColors'

const sails = ['1', '2', '3', '4', '5', '7', 'A4', '10-1']

describe('typedSails', () => {
  it('reads numbers, ranges and names', () => {
    expect(typedSails('1-3, 7', sails)).toEqual(['1', '2', '3', '7'])
    expect(typedSails('4–9 a4', sails)).toEqual(['4', '5', '7', 'A4'])
    expect(typedSails('10-1', sails)).toEqual(['10-1'])
  })
  it('takes an empty box or a star for all of them', () => {
    expect(typedSails(' ', sails)).toEqual(sails)
    expect(typedSails('*', sails)).toEqual(sails)
  })
  it('rejects sails nobody has', () => {
    expect(typedSails('1, 20', sails)).toBeNull()
    expect(typedSails('20-22', sails)).toBeNull()
    expect(typedSails('red', sails)).toBeNull()
  })
})

describe('sailRanges', () => {
  it('can be typed back in', () => {
    expect(sailRanges(['10', '9', 'B', '1', '2', '3', 'A4'])).toBe('1–3, 9–10, A4, B')
    expect(typedSails(sailRanges(sails), sails)!.sort()).toEqual([...sails].sort())
  })
  it('keeps zeros in front', () => {
    expect(sailRanges(['01', '02'])).toBe('01, 02')
  })
})

describe('sailsByColor', () => {
  it('puts sails of one color together, lowest first', () => {
    expect(sailsByColor({ 4: 'black', 1: 'red', 2: 'red', 7: 'red', 5: 'black' })).toEqual([
      { sails: '1–2, 7', color: 'red' },
      { sails: '4–5', color: 'black' },
    ])
  })
})

describe('nextSails', () => {
  it('goes on with as many as before, three at first', () => {
    expect(nextSails(['10', '1', '2', '3', '4', '5', '6'], new Set(), 0)).toBe('1–3')
    expect(nextSails(['10', '1', '2', '3', '4', '5', '6'], new Set(['1', '2']), 2)).toBe('3–4')
    expect(nextSails(['1', '2'], new Set(['1', '2']), 2)).toBe('')
  })
})
