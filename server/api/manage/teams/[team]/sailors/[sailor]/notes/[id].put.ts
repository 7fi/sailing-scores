import { coachNoteInput } from '../../../../../../../../shared/validation/schemas'
import { updateNote } from '../../../../../../../db/queries/coachNotes'

export default defineEventHandler(async (event) => {
  const { user, team, sailor } = await notesContext(event)
  await updateNote(team.id, sailor.id, user.id, requireIdParam(event, 'id'), await readInput(event, coachNoteInput))
  return { ok: true }
})
