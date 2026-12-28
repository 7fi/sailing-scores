/**
 * Cars for the team's events, and who rides in which.
 *
 * A seat counts only while its person is on the roster and hasn't said they're not going. That's looked at on every
 * read rather than cleared when it changes, so someone who changes their mind before anyone else has touched the cars
 * finds their seat again. Every write starts from the same view, and saves it.
 *
 * While managers plan a regatta, before publishing it, only they see its cars, and the people in its lineup can have a
 * seat as if they were on the roster already.
 */
import type { HubCar, HubEarlierCars, HubPerson, HubRides } from '../../../shared/types/hub'
import { carTitle, extraDays, moveRide, placeOf, seatsLeft, type RidePlace } from '../../../shared/utils/cars'
import type { HubCarChangeInput, HubCarInput, HubRideInput } from '../../../shared/validation/schemas'
import { connExec, connQuery, query, withTransaction, type Conn } from '../../utils/db'
import { fail } from '../../utils/http'
import { notFound } from '../../utils/params'
import { LIST_ROW, LIST_ROW_JOINS, listedPeople, personFinder, type ListRow } from './hub'
import { draftPeople } from './hubLineups'
import { eventAnswers } from './hubPractices'

/** For one event. Only to stop something running wild. */
const MAX_CARS = 60

type CarRow = ListRow & {
  id: number; title: string | null; driver_name: string | null; seats: number; leaves_day: number; leaves_at: string | null; leaves_from: string | null; note: string | null
}

/** An event's cars, first to leave first, with those of `coming` who have a place in them. Pass `conn` inside a transaction. */
export async function eventRides(eventId: number, people: HubPerson[], coming: HubPerson[], conn?: Conn): Promise<HubRides> {
  const read = <T>(sql: string) => (conn ? connQuery<T>(conn, sql, [eventId]) : query<T>(sql, [eventId]))
  const carSql = `SELECT l.id, l.name AS title, l.driver_name, l.seats, l.leaves_day, l.leaves_at, l.leaves_from, l.note, ${LIST_ROW}
                    FROM hub_cars l ${LIST_ROW_JOINS} WHERE l.event_id = ? ORDER BY l.leaves_day, l.leaves_at IS NULL, l.leaves_at, l.id`
  const peopleSql = `SELECT l.car_id, l.driver, ${LIST_ROW} FROM hub_car_people l ${LIST_ROW_JOINS} WHERE l.event_id = ? ORDER BY l.id`
  const cars = await read<CarRow>(carSql)
  const places = await read<ListRow & { car_id: number | null; driver: 0 | 1 }>(peopleSql)
  const find = personFinder(people)
  const keys = new Set(coming.map((p) => p.key))
  const placed = places.map((r) => ({ car: r.car_id, drives: !!r.driver, person: find(r) })).filter((r) => keys.has(r.person.key))
  return {
    cars: cars.map((c) => ({
      id: c.id,
      owner: c.sailor_id || c.user_id ? find(c) : null,
      name: c.title,
      driverName: c.driver_name,
      seats: c.seats,
      leavesDay: c.leaves_day,
      leavesAt: c.leaves_at?.slice(0, 5) ?? null,
      leavesFrom: c.leaves_from,
      note: c.note,
      driver: placed.find((r) => r.car === c.id && r.drives)?.person ?? null,
      riders: placed.filter((r) => r.car === c.id && !r.drives).map((r) => r.person),
    })),
    own: placed.filter((r) => r.car === null).map((r) => r.person),
  }
}

async function savePeople(conn: Conn, eventId: number, rides: HubRides) {
  const row = (car: number | null, drives: boolean) => (p: HubPerson) => [eventId, car, drives, p.sailorId, p.sailorId ? null : p.userId]
  const rows = [...rides.cars.flatMap((c) => [...(c.driver ? [c.driver].map(row(c.id, true)) : []), ...c.riders.map(row(c.id, false))]), ...rides.own.map(row(null, false))]
  await connExec(conn, 'DELETE FROM hub_car_people WHERE event_id = ?', [eventId])
  if (rows.length) await connExec(conn, 'INSERT INTO hub_car_people (event_id, car_id, driver, sailor_id, user_id) VALUES ?', [rows])
}

// ---------------------------------------------------------------- changing them

/** Who wants to change an event's cars, and which event. */
export interface CarRequest {
  teamId: number
  eventId: number
  userId: string
  manager: boolean
  today: string
}

/** The event as it is while nobody else can change its cars. */
interface Trip {
  conn: Conn
  assigned: boolean
  /** Days after the event's first. */
  lastDay: number
  rides: HubRides
  roster: HubPerson[]
  /** The people on the roster who haven't said they're not going. */
  coming: HubPerson[]
  /** The one asking, if they're on the roster. */
  me: HubPerson | undefined
}

/** Change an event's cars while nobody else can. `change` returns who is where from then on. `starts`: a manager doing this turns the cars on. */
async function changeCars(req: CarRequest, people: HubPerson[], change: (trip: Trip) => Promise<HubRides>, starts = false): Promise<HubRides> {
  const { teamId, eventId, userId } = req
  return withTransaction(async (conn) => {
    // The lock comes first and alone: a transaction sees the database as of its first ordinary read, which has to
    // come after whoever had the lock before has finished. Everything below uses `conn` for the same reason.
    const [locked] = await connQuery(conn, 'SELECT id FROM hub_events WHERE id = ? AND team_id = ? AND removed_at IS NULL FOR UPDATE', [eventId, teamId])
    if (!locked) notFound('Event')
    const [event] = await connQuery<{ planning: 0 | 1; everyone: 0 | 1; asks_rsvp: 0 | 1; cars: string; start_date: string; end_date: string }>(
      conn,
      `SELECT e.planning, e.everyone, e.asks_rsvp, e.cars, COALESCE(e.start_date, r.start_date) AS start_date, COALESCE(e.end_date, r.end_date) AS end_date
         FROM hub_events e LEFT JOIN regattas r ON r.id = e.regatta_id WHERE e.id = ?`,
      [eventId],
    )
    const { planning, everyone, cars } = event!
    if (req.manager ? cars === 'off' && !starts : planning || cars === 'off') fail(409, 'Cars are turned off for this event.')
    if (event!.end_date < req.today) fail(409, 'This event is over.')
    const listed = everyone ? people : await listedPeople('hub_event_roster', eventId, people, conn)
    const drafted = planning && !everyone ? await draftPeople(eventId, people, conn) : []
    const roster = [...listed, ...drafted.filter((p) => !listed.some((l) => l.key === p.key))]
    const answers = event!.asks_rsvp ? await eventAnswers(eventId, conn) : null
    const coming = roster.filter((p) => !p.userId || answers?.get(p.userId) !== 'not_going')
    const rides = await eventRides(eventId, people, coming, conn)
    const next = await change({
      conn, assigned: cars !== 'pick', lastDay: extraDays({ startDate: event!.start_date, endDate: event!.end_date }),
      rides, roster, coming, me: roster.find((p) => p.userId === userId),
    })
    await savePeople(conn, eventId, next)
    if (cars === 'off') await connExec(conn, "UPDATE hub_events SET cars = 'assigned' WHERE id = ?", [eventId])
    // Read again for the cars' own details, which `change` may have saved.
    return eventRides(eventId, people, coming, conn)
  })
}

function mustBeOnRoster({ me }: Trip): HubPerson {
  return me ?? fail(403, "You're not on this event's roster.")
}
/** Someone on the roster who may get a place. */
function comingPerson({ roster, coming, me }: Trip, key: string): HubPerson {
  const person = roster.find((p) => p.key === key) ?? fail(422, "They're not on this event's roster any more.")
  if (!coming.some((p) => p.key === key)) fail(409, person.key === me?.key ? "You said you're not going. Change your answer first." : `${person.name} said they're not going.`)
  return person
}

/** `moveRide`, or a sentence about why not. */
function placed(rides: HubRides, person: HubPerson, to: RidePlace): HubRides {
  const next = moveRide(rides, person, to)
  if (next === 'gone') fail(409, 'That car has been removed.')
  if (next === 'full') {
    const car = rides.cars.find((c) => to && to !== 'own' && c.id === to.car)!
    fail(409, to !== 'own' && to?.drives && car.driver ? `There's no seat left for ${car.driver.name}, who drives it now.` : `${carTitle(car)} is full.`)
  }
  return next
}

/** Give a car a new driver, or none. Whoever drove it stays aboard if there's a seat. */
function withDriver(trip: Trip, rides: HubRides, carId: number, key: string | null, manager: boolean): HubRides {
  const car = rides.cars.find((c) => c.id === carId)!
  if (key === (car.driver?.key ?? null)) return rides
  if (key === null) return placed(rides, car.driver!, seatsLeft(car) ? { car: carId, drives: false } : null)
  const driver = comingPerson(trip, key)
  // Naming a driver mustn't be a way to take someone out of the car they chose or were put in.
  const now = placeOf(rides, key)
  if (!manager && driver.key !== trip.me?.key && now && now !== 'own' && now.car !== carId) fail(409, `${driver.name} already has a place in another car.`)
  return placed(rides, driver, { car: carId, drives: true })
}

const ownColumns = (owner: HubPerson | null) => ({ sailor_id: owner?.sailorId ?? null, user_id: owner && !owner.sailorId ? owner.userId : null })

function checkDay({ lastDay }: Trip, day: number) {
  if (day > lastDay) fail(422, 'The event is over by the day the car leaves.')
}
function checkOwner(trip: Trip, key: string, carId?: number): HubPerson {
  const owner = trip.roster.find((p) => p.key === key) ?? fail(422, "They're not on this event's roster any more.")
  if (trip.rides.cars.some((c) => c.owner?.key === key && c.id !== carId)) {
    fail(409, owner.key === trip.me?.key ? 'You already have a car here. Change that one instead.' : `${owner.name} already has a car here.`)
  }
  return owner
}

/** Add a car. Sailors add their own; managers anyone's, or one that's nobody's. */
export function addCar(req: CarRequest, people: HubPerson[], input: HubCarInput) {
  return changeCars(req, people, async (trip) => {
    if (!req.manager) comingPerson(trip, mustBeOnRoster(trip).key)
    const ownerKey = req.manager ? input.owner : trip.me!.key
    if (trip.rides.cars.length >= MAX_CARS) fail(409, `An event can have at most ${MAX_CARS} cars.`)
    checkDay(trip, input.leavesDay)
    const owner = ownerKey ? checkOwner(trip, ownerKey) : null
    if (!owner && !input.name) fail(422, 'Say whose car it is, or give it a name.')
    const { insertId: id } = await connExec(trip.conn, 'INSERT INTO hub_cars SET ?', [
      {
        event_id: req.eventId, ...ownColumns(owner), name: owner ? null : input.name, driver_name: input.driver ? null : input.driverName, seats: input.seats,
        leaves_day: input.leavesDay, leaves_at: input.leavesAt, leaves_from: input.leavesFrom, note: input.note, created_by: req.userId,
      },
    ])
    const car: HubCar = { ...input, id, owner, driver: null, riders: [] }
    const rides = withDriver(trip, { ...trip.rides, cars: [...trip.rides.cars, car] }, id, input.driver, req.manager)
    // Someone who has another person drive their car rides along, unless they have a place already.
    const comesAlong = owner && trip.coming.includes(owner) && !placeOf(rides, owner.key) && input.seats > 0
    return comesAlong ? placed(rides, owner, { car: id, drives: false }) : rides
  }, true)
}

/** The car, if the one asking may change it. */
function myCar(req: CarRequest, { rides, me }: Trip, carId: number): HubCar {
  const car = rides.cars.find((c) => c.id === carId) ?? fail(409, 'That car has been removed.')
  if (!req.manager && !(me && car.owner?.key === me.key)) fail(403, 'Only its owner or a manager can change this car.')
  return car
}

/** Change what's given and leave the rest. */
export function changeCar(req: CarRequest, people: HubPerson[], carId: number, input: HubCarChangeInput) {
  return changeCars(req, people, async (trip) => {
    const car = myCar(req, trip, carId)
    if (!req.manager && input.owner !== undefined && input.owner !== trip.me!.key) fail(403, 'Only a manager can give a car to someone else.')
    const owner = input.owner === undefined ? car.owner : input.owner ? checkOwner(trip, input.owner, carId) : null
    const name = owner ? null : (input.name === undefined ? car.name : input.name)
    if (!owner && !name) fail(422, 'Say whose car it is, or give it a name.')
    if (input.leavesDay !== undefined && input.leavesDay !== car.leavesDay) checkDay(trip, input.leavesDay)
    const seats = input.seats ?? car.seats
    let rides: HubRides = { ...trip.rides, cars: trip.rides.cars.map((c) => (c.id === carId ? { ...c, seats } : c)) }
    if (input.driver !== undefined) rides = withDriver(trip, rides, carId, input.driver, req.manager)
    const riders = rides.cars.find((c) => c.id === carId)!.riders.length
    if (riders > seats && seats < car.seats) {
      fail(422, `${riders === 1 ? '1 person has a seat' : `${riders} people have seats`} in this car, so it needs at least ${riders}.${req.manager ? ' Take someone out first to have fewer.' : ''}`)
    }
    const drivenBySomeone = rides.cars.find((c) => c.id === carId)!.driver
    const driverName = drivenBySomeone ? null : input.driverName === undefined ? car.driverName : input.driverName
    await connExec(trip.conn, 'UPDATE hub_cars SET ? WHERE id = ?', [
      {
        ...ownColumns(owner), name, seats, driver_name: driverName, leaves_day: input.leavesDay ?? car.leavesDay,
        leaves_at: input.leavesAt === undefined ? car.leavesAt : input.leavesAt, leaves_from: input.leavesFrom === undefined ? car.leavesFrom : input.leavesFrom,
        note: input.note === undefined ? car.note : input.note,
      },
      carId,
    ])
    return rides
  })
}

/** Remove a car. Its people need a seat again. `seen` is how many the page showed in it, so nobody is put out unseen. */
export function removeCar(req: CarRequest, people: HubPerson[], carId: number, seen: number) {
  return changeCars(req, people, async (trip) => {
    const car = myCar(req, trip, carId)
    if (car.riders.length > seen) fail(409, `${car.riders.at(-1)!.name} just got a seat in it. Look who's in it now, then remove it.`)
    await connExec(trip.conn, 'DELETE FROM hub_cars WHERE id = ?', [carId])
    return { ...trip.rides, cars: trip.rides.cars.filter((c) => c.id !== carId) }
  })
}

/** Give someone a place, or take theirs. Sailors move only themselves, and only where everyone picks their own seat. */
export function moveInCars(req: CarRequest, people: HubPerson[], { person: key, to }: HubRideInput) {
  return changeCars(req, people, async (trip) => {
    if (!req.manager) {
      if (mustBeOnRoster(trip).key !== key) fail(403, 'Only a manager can move other people.')
      const now = placeOf(trip.rides, key)
      // Where seats are assigned they can still say that they don't need one, until they've been given one.
      if (trip.assigned && ((to && to !== 'own') || (now && now !== 'own'))) fail(403, 'Your managers decide who rides where. Ask one of them to move you.')
      const target = to && to !== 'own' && to.drives ? trip.rides.cars.find((c) => c.id === to.car) : undefined
      const driver = target?.driver?.name ?? target?.driverName
      if (driver && target?.driver?.key !== key) fail(409, `${driver} already drives that car.`)
    }
    const person = to ? comingPerson(trip, key) : trip.roster.find((p) => p.key === key)
    // Whoever has left the roster has no place any more.
    if (!person) return trip.rides
    const next = placed(trip.rides, person, to)
    if (to && to !== 'own' && to.drives) await connExec(trip.conn, 'UPDATE hub_cars SET driver_name = NULL WHERE id = ?', [to.car])
    return next
  })
}

// ---------------------------------------------------------------- copying

/** Events of the team with cars that started before this one or on the same day, latest first. */
export function earlierCars(teamId: number, eventId: number): Promise<HubEarlierCars[]> {
  return query<HubEarlierCars>(
    `SELECT e.id, COALESCE(e.title, r.name) AS title, COALESCE(e.start_date, r.start_date) AS startDate, COALESCE(e.end_date, r.end_date) AS endDate, COUNT(*) AS cars
       FROM hub_events e
       JOIN hub_cars c ON c.event_id = e.id
       LEFT JOIN regattas r ON r.id = e.regatta_id
      WHERE e.team_id = ? AND e.id <> ? AND e.removed_at IS NULL
        AND COALESCE(e.start_date, r.start_date) <= (SELECT COALESCE(x.start_date, xr.start_date) FROM hub_events x LEFT JOIN regattas xr ON xr.id = x.regatta_id WHERE x.id = ?)
      GROUP BY e.id, title, startDate, endDate
      ORDER BY startDate DESC, e.start_time DESC, e.id DESC
      LIMIT 25`,
    [teamId, eventId, eventId],
  )
}

/**
 * Add the cars of an earlier event, and if asked, the people in them. Only for people who are coming to this one and
 * have no place yet; a car is left out if its owner isn't, or if it's here already.
 */
export async function copyCars(req: CarRequest, people: HubPerson[], fromId: number, withPeople: boolean) {
  const left: string[] = []
  let added = 0
  const rides = await changeCars(req, people, async (trip) => {
    const [from] = await connQuery(trip.conn, 'SELECT id FROM hub_events WHERE id = ? AND team_id = ? AND removed_at IS NULL', [fromId, req.teamId])
    if (!from || fromId === req.eventId) fail(422, 'Choose another event of the team.')
    const old = await eventRides(fromId, people, trip.coming, trip.conn)
    const isComing = (p: HubPerson) => trip.coming.some((c) => c.key === p.key)
    const here = trip.rides.cars
    let next = trip.rides
    left.length = added = 0
    for (const car of old.cars) {
      const already = here.some((c) => (car.owner ? c.owner?.key === car.owner.key : !c.owner && c.name === car.name))
      if (already || (car.owner && !isComing(car.owner)) || next.cars.length >= MAX_CARS) {
        left.push(carTitle(car))
        continue
      }
      const day = Math.min(car.leavesDay, trip.lastDay)
      const { insertId: id } = await connExec(trip.conn, 'INSERT INTO hub_cars SET ?', [
        {
          event_id: req.eventId, ...ownColumns(car.owner), name: car.name, driver_name: car.driverName, seats: car.seats, leaves_day: day, leaves_at: car.leavesAt,
          leaves_from: car.leavesFrom, note: car.note, created_by: req.userId,
        },
      ])
      added++
      const free = (p: HubPerson | null) => p && !placeOf(next, p.key)
      next = { ...next, cars: [...next.cars, { ...car, id, driver: free(car.driver) ? car.driver : null, riders: [] }] }
      for (const p of withPeople ? car.riders : []) if (free(p)) next = placed(next, p, { car: id, drives: false })
    }
    return next
  }, true)
  return { rides, added, left }
}
