import { describe, expect, it } from 'vitest'
import { carTitle, extraDays, leavesOn, moveRide, placeOf, seatsLeft, type Rides } from './cars'

type P = { key: string }
const [ann, ben, cam, dee] = ['ann', 'ben', 'cam', 'dee'].map((key) => ({ key })) as [P, P, P, P]
const car = (id: number, seats: number, driver: P | null, ...riders: P[]) => ({ id, seats, driver, riders })
const show = (r: Rides<P> | string) =>
  typeof r === 'string' ? r : [...r.cars.map((c) => `${c.id}:${c.driver?.key ?? '-'}+${c.riders.map((p) => p.key).join(',')}`), `own:${r.own.map((p) => p.key).join(',')}`].join(' ')

describe('moveRide', () => {
  const rides: Rides<P> = { cars: [car(1, 2, ann, ben), car(2, 1, null)], own: [dee] }

  it('gives someone the next seat', () => {
    expect(show(moveRide(rides, cam, { car: 1, drives: false }))).toBe('1:ann+ben,cam 2:-+ own:dee')
  })
  it('moves them out of wherever they were', () => {
    expect(show(moveRide(rides, ben, { car: 2, drives: false }))).toBe('1:ann+ 2:-+ben own:dee')
    expect(show(moveRide(rides, dee, { car: 2, drives: true }))).toBe('1:ann+ben 2:dee+ own:')
    expect(show(moveRide(rides, ann, 'own'))).toBe('1:-+ben 2:-+ own:dee,ann')
    expect(show(moveRide(rides, ben, null))).toBe('1:ann+ 2:-+ own:dee')
  })
  it('refuses a full car and one that is gone', () => {
    const full: Rides<P> = { cars: [car(1, 1, ann, ben)], own: [] }
    expect(moveRide(full, cam, { car: 1, drives: false })).toBe('full')
    expect(moveRide(full, cam, { car: 9, drives: false })).toBe('gone')
    expect(moveRide({ cars: [car(1, 0, ann)], own: [] }, cam, { car: 1, drives: false })).toBe('full')
  })
  it('lets a passenger and the driver trade places in a full car', () => {
    expect(show(moveRide({ cars: [car(1, 1, ann, ben)], own: [] }, ben, { car: 1, drives: true }))).toBe('1:ben+ann own:')
  })
  it('refuses a new driver when there is no seat for the one before', () => {
    expect(moveRide({ cars: [car(1, 1, ann, ben)], own: [] }, cam, { car: 1, drives: true })).toBe('full')
    expect(show(moveRide({ cars: [car(1, 2, ann, ben)], own: [] }, cam, { car: 1, drives: true }))).toBe('1:cam+ben,ann own:')
  })
  it('changes nothing for someone already there', () => {
    expect(moveRide(rides, ben, { car: 1, drives: false })).toBe(rides)
    expect(moveRide(rides, ann, { car: 1, drives: true })).toBe(rides)
  })
  it('does not turn a driver into a passenger of a full car', () => {
    expect(moveRide({ cars: [car(1, 1, ann, ben)], own: [] }, ann, { car: 1, drives: false })).toBe('full')
  })
  it('leaves its input alone', () => {
    moveRide(rides, cam, { car: 1, drives: true })
    expect(show(rides)).toBe('1:ann+ben 2:-+ own:dee')
  })
})

describe('cars', () => {
  it('know who is where', () => {
    const rides: Rides<P> = { cars: [car(1, 2, ann, ben)], own: [dee] }
    expect(placeOf(rides, 'ann')).toEqual({ car: 1, drives: true })
    expect(placeOf(rides, 'ben')).toEqual({ car: 1, drives: false })
    expect(placeOf(rides, 'dee')).toBe('own')
    expect(placeOf(rides, 'cam')).toBeNull()
  })
  it('never have fewer than no seats left', () => {
    expect(seatsLeft(car(1, 1, null, ann, ben))).toBe(0)
  })
  it('are called after their owner, or what they are', () => {
    const owner = (name: string) => ({ owner: { key: 's1', sailorId: 1, userId: null, name, slug: null, gradYear: null, role: null }, name: null })
    expect(carTitle(owner('Ann Lee'))).toBe("Ann Lee's car")
    expect(carTitle(owner('Bo Harris'))).toBe("Bo Harris' car")
    expect(carTitle({ owner: null, name: 'Rental van' })).toBe('Rental van')
    expect(carTitle({ owner: null, name: null })).toBe('Car')
  })
  it('leave on a day counted from the first of the event', () => {
    expect(leavesOn({ startDate: '2027-01-01' }, -1)).toBe('2026-12-31')
    expect(extraDays({ startDate: '2027-03-13', endDate: '2027-03-14' })).toBe(1)
    expect(extraDays({ startDate: '2027-03-13', endDate: '2027-03-13' })).toBe(0)
  })
})
