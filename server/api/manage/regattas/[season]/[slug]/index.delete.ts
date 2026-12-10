import { deleteRegatta } from '../../../../../db/queries/manageRegattas'

export default defineEventHandler(async (event) => {
  const { row } = await regattaContext(event)
  await deleteRegatta(row.id)
  return { ok: true }
})
