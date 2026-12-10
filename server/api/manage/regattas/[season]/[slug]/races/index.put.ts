import { raceInput } from '../../../../../../../shared/validation/schemas'
import { saveRace } from '../../../../../../db/queries/scoring'

/** Save one race's finishes (every division's in combined scoring) and rescore. */
export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await saveRace(row.id, await readInput(event, raceInput))
  return { ok: true }
})
