import { regattaRpMissing } from '../../../../../../db/queries/rpGaps'

/** The teams whose RP misses someone, for the scorer: finalizing locks it. */
export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  return { missing: await regattaRpMissing(row.id) }
})
