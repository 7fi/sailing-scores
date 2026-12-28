import { hubRsvpInput } from '../../../../../../shared/validation/schemas'
import { answerPractice } from '../../../../../db/queries/hubPractices'
import { today } from '../../../../../notifications/rules'

/** This user says whether they're going to a practice. */
export default defineEventHandler(async (event) => {
  const { user, team, clock } = await hubContext(event)
  const id = requireIdParam(event, 'id')
  const { answer } = await readInput(event, hubRsvpInput)
  await answerPractice(team.id, id, user.id, answer, today(clock))
  sendToHub(team.id, { type: 'practice', eventId: id })
  // The number on their own Events tab, wherever they have the hub open.
  sendToHub(team.id, { type: 'events' }, [user.id])
  return { ok: true }
})
