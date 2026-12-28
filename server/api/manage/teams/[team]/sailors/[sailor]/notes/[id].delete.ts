import { deleteNote } from '../../../../../../../db/queries/coachNotes'

export default defineEventHandler(async (event) => {
  const { user, team, sailor } = await notesContext(event)
  await deleteNote(team.id, sailor.id, user.id, requireIdParam(event, 'id'))
  return { ok: true }
})
