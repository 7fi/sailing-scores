import { removeEntry } from '../../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await removeEntry(row.id, requireIdParam(event, 'entryId'))
  return { ok: true }
})
