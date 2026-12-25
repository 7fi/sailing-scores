import { describe, expect, it } from 'vitest'
import { movePerson, type Pair } from './pairs'

const [ann, ben, cam, dee] = ['ann', 'ben', 'cam', 'dee'].map((key) => ({ key })) as [P, P, P, P]
type P = { key: string }
const pair = (id: number, skipper: P | null, crew: P | null): Pair<P> => ({ id, skipper, crew })
const show = (pairs: Pair<P>[]) => pairs.map((p) => `${p.id}:${p.skipper?.key ?? '-'}/${p.crew?.key ?? '-'}`)

describe('movePerson', () => {
  it('starts a new pair and fills it', () => {
    const one = movePerson([], ann, { pair: null, seat: 'skipper' })
    expect(show(one)).toEqual(['1:ann/-'])
    expect(show(movePerson(one, ben, { pair: 1, seat: 'crew' }))).toEqual(['1:ann/ben'])
  })
  it('swaps two people who are both in pairs', () => {
    expect(show(movePerson([pair(1, ann, ben), pair(2, cam, dee)], ann, { pair: 2, seat: 'crew' }))).toEqual(['1:dee/ben', '2:cam/ann'])
    expect(show(movePerson([pair(1, ann, ben)], ann, { pair: 1, seat: 'crew' }))).toEqual(['1:ben/ann'])
  })
  it('replaces someone when the newcomer has no seat to swap', () => {
    expect(show(movePerson([pair(1, ann, ben)], cam, { pair: 1, seat: 'crew' }))).toEqual(['1:ann/cam'])
  })
  it('takes someone out, and drops the pair once it is empty', () => {
    const half = movePerson([pair(1, ann, ben), pair(2, cam, null)], ben, null)
    expect(show(half)).toEqual(['1:ann/-', '2:cam/-'])
    expect(show(movePerson(half, ann, null))).toEqual(['2:cam/-'])
    expect(show(movePerson(half, dee, null))).toEqual(['1:ann/-', '2:cam/-'])
  })
  it('leaves a seat alone when its own person is dropped on it', () => {
    expect(show(movePerson([pair(1, ann, ben)], ann, { pair: 1, seat: 'skipper' }))).toEqual(['1:ann/ben'])
    expect(show(movePerson([pair(1, ann, null)], ann, { pair: 1, seat: 'skipper' }))).toEqual(['1:ann/-'])
  })
  it('makes a new pair when the one aimed at has gone', () => {
    expect(show(movePerson([pair(1, ann, ben)], cam, { pair: 7, seat: 'crew' }))).toEqual(['1:ann/ben', '2:-/cam'])
  })
  it('does not change its input', () => {
    const before = [pair(1, ann, ben)]
    movePerson(before, ann, null)
    expect(show(before)).toEqual(['1:ann/ben'])
  })
})
