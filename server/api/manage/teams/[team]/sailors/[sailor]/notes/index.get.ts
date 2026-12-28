import type { CoachNotes } from '../../../../../../../../shared/types/api'
import { coachNotes } from '../../../../../../../db/queries/coachNotes'
import { today } from '../../../../../../../notifications/rules'

/** The notes the signed-in user can read on one of the team's sailors. */
export default defineEventHandler(async (event): Promise<CoachNotes> => {
  const { user, team, sailor } = await notesContext(event)
  const { id: _id, ...person } = sailor
  return { team: { slug: team.slug, schoolName: team.schoolName }, sailor: person, today: today(teamClock(team)), ...(await coachNotes(team.id, sailor.id, user.id)) }
})
