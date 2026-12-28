import { removeCar } from '../../../../../../db/queries/hubCars'

/** Remove a car. `?seen=` is how many passengers the page showed in it. */
export default defineEventHandler(async (event) => {
  const { req, people } = await carContext(event)
  const seen = Number(getQuery(event).seen) || 0
  return carsChanged(req, await removeCar(req, people, requireIdParam(event, 'carId'), seen))
})
