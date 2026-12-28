import { removeTeamPenalty } from '../../../../../../db/queries/teamScoring'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await removeTeamPenalty(row.id, requireIdParam(event, 'penaltyId'))
  return { ok: true }
})
