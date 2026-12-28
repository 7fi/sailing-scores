import { hubRideInput } from '../../../../../../shared/validation/schemas'
import { moveInCars } from '../../../../../db/queries/hubCars'

/** Give someone a place in a car, or take theirs. */
export default defineEventHandler(async (event) => {
  const { req, people } = await carContext(event)
  return carsChanged(req, await moveInCars(req, people, await readInput(event, hubRideInput)))
})
