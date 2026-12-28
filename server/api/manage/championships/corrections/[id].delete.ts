import { removeCorrection } from '../../../../db/queries/championships'

/** Site admins: take back what was said. Two admins removing the same one is fine. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  await removeCorrection(requireIdParam(event, 'id'))
  return { ok: true }
})
