/** Who rides in which car to an event. The page and the server both use it, so a tap or a drop shows at once. */
import type { HubCar } from '../types/hub'
import { addDays } from './weekend'

export interface CarPeople<P> {
  id: number
  /** For passengers, so without the driver's. */
  seats: number
  driver: P | null
  /** In the order they got their seats. */
  riders: P[]
}
/** Everyone is in one of these places at most. Whoever is in none still needs a seat. */
export interface Rides<P, C extends CarPeople<P> = CarPeople<P>> {
  cars: C[]
  /** People getting there another way. */
  own: P[]
}
/** A place in a car, getting there another way, or neither. */
export type RidePlace = { car: number; drives: boolean } | 'own' | null

export const seatsLeft = (car: CarPeople<unknown>) => Math.max(0, car.seats - car.riders.length)

/** Where someone is now. */
export function placeOf<P extends { key: string }>(rides: Rides<P>, key: string): RidePlace {
  for (const car of rides.cars) {
    if (car.driver?.key === key) return { car: car.id, drives: true }
    if (car.riders.some((p) => p.key === key)) return { car: car.id, drives: false }
  }
  return rides.own.some((p) => p.key === key) ? 'own' : null
}

/**
 * Put someone in a place, out of the one they had. A new driver gives the one before a passenger's seat. Returns
 * why it can't be done instead if the car is gone or has no seat left.
 */
export function moveRide<P extends { key: string }, C extends CarPeople<P>>(rides: Rides<P, C>, person: P, to: RidePlace): Rides<P, C> | 'gone' | 'full' {
  const other = (p: P | null) => p?.key !== person.key
  const target = to && to !== 'own' ? to : null
  const now = placeOf(rides, person.key)
  if (target && now && now !== 'own' && now.car === target.car && now.drives === target.drives) return rides

  const cars = rides.cars.map((c) => ({ ...c, driver: other(c.driver) ? c.driver : null, riders: c.riders.filter(other) }))
  const own = rides.own.filter(other)
  if (to === 'own') return { cars, own: [...own, person] }
  if (!target) return { cars, own }

  const car = cars.find((c) => c.id === target.car)
  if (!car) return 'gone'
  const rider = target.drives ? car.driver : person
  if (rider) {
    if (!seatsLeft(car)) return 'full'
    car.riders.push(rider)
  }
  if (target.drives) car.driver = person
  return { cars, own }
}

/** "Ann Lee's car", or what it's called if it's nobody's. */
export const carTitle = (car: Pick<HubCar, 'owner' | 'name'>) => (car.owner ? `${possessive(car.owner.name)} car` : (car.name ?? 'Car'))
/** "Ann Lee's", "Bo Harris'" */
export const possessive = (name: string) => `${name}'${/s$/i.test(name) ? '' : 's'}`

/** The day a car leaves, which moves along with its event. */
export const leavesOn = (event: { startDate: string }, day: number) => addDays(event.startDate, day)
/** How many days an event lasts after its first. */
export const extraDays = (e: { startDate: string; endDate: string }) => Math.round((Date.parse(e.endDate) - Date.parse(e.startDate)) / 86_400_000)
