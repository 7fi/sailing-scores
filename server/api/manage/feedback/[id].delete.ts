import { deleteFeedback } from '../../../db/queries/feedback'

/** Erase a message from the contact page: spam, or one whose writer asks for it. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  await deleteFeedback(requireIdParam(event, 'id'))
  return { ok: true }
})
