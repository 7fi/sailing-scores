import { deleteRound } from '../../../../../../../db/queries/teamRounds'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await deleteRound(row.id, requireIdParam(event, 'roundId'))
  return { ok: true }
})
