import { coachNoteInput } from '../../../../../../../../shared/validation/schemas'
import { addNote } from '../../../../../../../db/queries/coachNotes'

export default defineEventHandler(async (event) => {
  const { user, team, sailor } = await notesContext(event)
  await addNote(team.id, sailor.id, user.id, await readInput(event, coachNoteInput))
  return { ok: true }
})
