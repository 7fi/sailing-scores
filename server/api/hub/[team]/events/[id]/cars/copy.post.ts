import { hubCopyCarsInput } from '../../../../../../../shared/validation/schemas'
import { copyCars } from '../../../../../../db/queries/hubCars'

/** Add the cars of an earlier event. */
export default defineEventHandler(async (event) => {
  const { req, people } = await carContext(event, { managersOnly: true })
  const { from, people: withPeople } = await readInput(event, hubCopyCarsInput)
  return carsChanged(req, await copyCars(req, people, from, withPeople))
})
