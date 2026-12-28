import { hubCarInput } from '../../../../../../../shared/validation/schemas'
import { addCar } from '../../../../../../db/queries/hubCars'

/** Add a car: your own, or for a manager anyone's. */
export default defineEventHandler(async (event) => {
  const { req, people } = await carContext(event)
  return carsChanged(req, await addCar(req, people, await readInput(event, hubCarInput)))
})
