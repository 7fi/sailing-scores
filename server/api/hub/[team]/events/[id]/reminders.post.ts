import { hubPeople } from '../../../../../db/queries/hub'
import { hubEvent } from '../../../../../db/queries/hubEvents'
import { remind } from '../../../../../db/queries/hubReminders'

/** Email the people who haven't answered a practice. */
export default defineEventHandler(async (event) => {
  const { user, team, manager } = await hubManagerContext(event)
  const id = requireIdParam(event, 'id')
  const [clock, people] = [hubClock(), await hubPeople(team.id)]
  const practice = await hubEvent(team.id, id, { userId: user.id, manager, clock }, people)
  if (!practice.asksRsvp) fail(409, "This event doesn't ask who's going.")
  if (!practice.reminder) fail(409, 'This practice has already started.')
  const roster = practice.everyone ? people : practice.roster
  await remind(team.id, practice, roster.filter((p) => !practice.answers[p.key]), user.id, clock)
  sendToHub(team.id, { type: 'practice', eventId: id })
  return { ok: true }
})
