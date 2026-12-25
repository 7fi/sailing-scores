import { hubEnabled } from '../../../../db/queries/hub'

/** Whether the team's hub is on. */
export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  return { enabled: await hubEnabled(team.id) }
})
