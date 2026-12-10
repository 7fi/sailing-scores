import { removeManager } from '../../../../../db/queries/manageTeams'

export default defineEventHandler(async (event) => {
  const { team } = await teamContext(event)
  await removeManager(team.id, requireParam(event, 'userId'))
  return { ok: true }
})
