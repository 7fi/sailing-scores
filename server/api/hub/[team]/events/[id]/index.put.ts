import { hubEventInput, hubRegattaEventInput } from '../../../../../../shared/validation/schemas'
import { hubPeople } from '../../../../../db/queries/hub'
import { hubEvent, updateEvent } from '../../../../../db/queries/hubEvents'

/** Change an event and its roster, and tell those on it if it was moved. A regatta's name and dates come from the regatta. */
export default defineEventHandler(async (event) => {
  const ctx = await hubManagerContext(event)
  const { team, user, clock } = ctx
  const id = requireIdParam(event, 'id')
  const people = await hubPeople(team.id)
  const read = () => hubEvent(team.id, id, { userId: user.id, manager: true, clock }, people)
  const before = await read()
  const input = before.regatta ? await readInput(event, hubRegattaEventInput) : await readInput(event, hubEventInput)
  await updateEvent(id, input, people)
  sendToHub(team.id, { type: 'events' })
  announceEventChange(ctx, before, await read(), people)
  return { ok: true }
})
