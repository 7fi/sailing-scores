import type { CoachNotes } from '../../../../../../../../shared/types/api'
import { todayIn } from '../../../../../../../../shared/utils/weekend'
import { coachNotes } from '../../../../../../../db/queries/coachNotes'

/** The notes the signed-in user can read on one of the team's sailors. */
export default defineEventHandler(async (event): Promise<CoachNotes> => {
  const { user, team, sailor } = await notesContext(event)
  const { id: _id, ...person } = sailor
  return { team: { slug: team.slug, schoolName: team.schoolName }, sailor: person, today: todayIn(useRuntimeConfig().timezone), ...(await coachNotes(team.id, sailor.id, user.id)) }
})
