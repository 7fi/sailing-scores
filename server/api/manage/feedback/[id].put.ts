import { feedbackDoneInput } from '../../../../shared/validation/schemas'
import { setFeedbackDone } from '../../../db/queries/feedback'

/** Say a message from the contact page is done, or open it again. */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const { done } = await readInput(event, feedbackDoneInput)
  await setFeedbackDone(requireIdParam(event, 'id'), done)
  return { ok: true }
})
