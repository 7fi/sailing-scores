import { hubCarChangeInput } from '../../../../../../../shared/validation/schemas'
import { changeCar } from '../../../../../../db/queries/hubCars'

/** Change a car's details, only the ones given. */
export default defineEventHandler(async (event) => {
  const { req, people } = await carContext(event)
  const carId = requireIdParam(event, 'carId')
  return carsChanged(req, await changeCar(req, people, carId, await readInput(event, hubCarChangeInput)))
})
