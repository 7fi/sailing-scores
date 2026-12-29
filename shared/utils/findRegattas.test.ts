import { describe, expect, it } from 'vitest'
import type { SailorResult } from '../types/api'
import { findRegatta } from './findRegattas'

const boat = (name: string, venue: string | null, ...partners: string[]) =>
  ({ regatta: { name, venue }, lineups: partners.map((p) => ({ sailors: [{ name: p }], races: [1] })) }) as unknown as SailorResult

describe('findRegatta', () => {
  const boats = [boat('Fall Open', 'Charles River Basin', 'Ann Lee', 'Zoë Charles'), boat('Fall Open', 'Charles River Basin', 'Ann Lee')]

  it('finds by name, without saying so', () => {
    expect(findRegatta(boats, 'fall')).toEqual({ venue: null, partners: [] })
  })
  it('finds by venue and by partner, and says which', () => {
    expect(findRegatta(boats, 'river')).toEqual({ venue: 'Charles River Basin', partners: [] })
    expect(findRegatta(boats, 'ann lee')).toEqual({ venue: null, partners: ['Ann Lee'] })
    expect(findRegatta(boats, 'charles')).toEqual({ venue: 'Charles River Basin', partners: ['Zoë Charles'] })
  })
  it('keeps to one place when all the words are in it', () => {
    expect(findRegatta(boats, 'charles river')).toEqual({ venue: 'Charles River Basin', partners: [] })
  })
  it('takes words from several places', () => {
    expect(findRegatta(boats, 'ann fall')).toEqual({ venue: null, partners: ['Ann Lee'] })
  })
  it('ignores accents and capitals', () => {
    expect(findRegatta(boats, 'ZOE')?.partners).toEqual(['Zoë Charles'])
  })
  it('leaves out the rest', () => {
    expect(findRegatta(boats, 'ann spring')).toBeNull()
    expect(findRegatta([boat('Laser Open', null)], 'river')).toBeNull()
  })
  it('has everything when nothing is typed', () => {
    expect(findRegatta(boats, '  ')).toEqual({ venue: null, partners: [] })
  })
})
