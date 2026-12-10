import { removeScorer } from '../../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await removeScorer(row.id, requireParam(event, 'userId'))
  return { ok: true }
})
