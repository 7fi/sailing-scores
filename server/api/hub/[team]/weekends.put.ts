import { hubWeekendsInput } from '../../../../shared/validation/schemas'
import { saveWeekends } from '../../../db/queries/hubAvailability'

/** Say which weekends this user, or `?person=` for a manager, can and can't make. */
export default defineEventHandler(async (event) => {
  const { team, person } = await weekendsContext(event)
  await saveWeekends(team.id, person.sailorId, await readInput(event, hubWeekendsInput))
  await sendToManagers(team.id, { type: 'weekends' }, person.userId ? [person.userId] : [])
  return { ok: true }
})
