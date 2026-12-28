import { earlierCars } from '../../../../../../db/queries/hubCars'

/** Earlier events whose cars a manager can copy to this one. */
export default defineEventHandler(async (event) => {
  const { team } = await hubManagerContext(event)
  return { events: await earlierCars(team.id, requireIdParam(event, 'id')) }
})
