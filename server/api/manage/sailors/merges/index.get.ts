import { listMerges } from '../../../../db/queries/sailorMerges'

export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  return listMerges()
})
