import { notedSailors } from '../../../../db/queries/coachNotes'

/** The sailors the signed-in user can read private notes on. None for a site admin who isn't on the team. */
export default defineEventHandler(async (event) => {
  const { user, team } = await teamContext(event)
  return notedSailors(team.id, user.id)
})
