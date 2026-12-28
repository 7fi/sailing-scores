import { qualifyingInput } from '../../../../../../shared/validation/schemas'
import { setQualifyingPlaces } from '../../../../../db/queries/teamScoring'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  const input = await readInput(event, qualifyingInput)
  await setQualifyingPlaces(row.id, input.places)
  return { ok: true }
})
