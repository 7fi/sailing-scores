import { todayIn } from '../../../../../../shared/utils/weekend'
import { hubRsvpInput } from '../../../../../../shared/validation/schemas'
import { answerPractice } from '../../../../../db/queries/hubPractices'

/** This user says whether they're going to a practice. */
export default defineEventHandler(async (event) => {
  const { user, team } = await hubContext(event)
  const id = requireIdParam(event, 'id')
  const { answer } = await readInput(event, hubRsvpInput)
  await answerPractice(team.id, id, user.id, answer, todayIn(useRuntimeConfig().timezone))
  sendToHub(team.id, { type: 'practice', eventId: id })
  // The number on their own Events tab, wherever they have the hub open.
  sendToHub(team.id, { type: 'events' }, [user.id])
  return { ok: true }
})
