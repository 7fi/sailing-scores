import { setPlacesInput } from '../../../../../../shared/validation/schemas'
import { setPlaces } from '../../../../../db/queries/teamScoring'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await setPlaces(row.id, await readInput(event, setPlacesInput))
  return { ok: true }
})
