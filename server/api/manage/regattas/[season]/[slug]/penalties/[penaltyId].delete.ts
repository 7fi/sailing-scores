import { removePenalty } from '../../../../../../db/queries/scoring'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await removePenalty(row.id, requireIdParam(event, 'penaltyId'))
  return { ok: true }
})
