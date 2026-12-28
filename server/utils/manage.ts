import type { H3Event } from 'h3'
import { canManageTeam, isSiteAdmin, regattaAccess } from '../db/queries/access'
import { notedSailor } from '../db/queries/coachNotes'
import { TECHSCORE_MESSAGE, hasManagePages, regattaBySlug } from '../db/queries/manageRegattas'
import { findTeam } from '../db/queries/teams'

/**
 * The signed-in user, the regatta from /api/manage/regattas/[season]/[slug] and what they may do.
 * `need`: 'score' for details, entries, finishes and penalties; 'any' to read the manage pages,
 * which RP-only users can open too. Nobody can manage team racing copied from techscore.
 */
export async function regattaContext(event: H3Event, need: 'score' | 'any' = 'score') {
  const user = await requireUser(event)
  const row = await regattaBySlug(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!hasManagePages(row)) fail(409, TECHSCORE_MESSAGE)
  const access = await regattaAccess(user.id, row.id)
  if (need === 'score' && !access.score) fail(403, "Only this regatta's scorers can do that.")
  if (need === 'any' && !access.score && !access.rpEntryIds.length) fail(403, "You don't manage any team in this regatta.")
  return { user, row, access }
}

/** The signed-in user and the team from /api/manage/teams/[team], if they manage it (or are an admin). */
export async function teamContext(event: H3Event) {
  const user = await requireUser(event)
  const team = await findTeam(requireParam(event, 'team'))
  if (!team) notFound('Team')
  if (!(await canManageTeam(user.id, team.id))) fail(403, "Only this team's managers can do that.")
  return { user, team }
}

/**
 * The signed-in user, the team and the sailor from /api/manage/teams/[team]/sailors/[sailor], for private notes. Only
 * people who manage the team themselves: everyone else, site admins too, gets the same 404 whatever is there.
 */
export async function notesContext(event: H3Event) {
  const user = await requireUser(event)
  const team = await findTeam(requireParam(event, 'team'))
  const sailor = team && (await notedSailor(team.id, user.id, requireParam(event, 'sailor')))
  if (!team || !sailor) notFound('Page')
  return { user, team, sailor }
}

export async function requireAdmin(event: H3Event) {
  const user = await requireUser(event)
  if (!(await isSiteAdmin(user.id))) fail(403, 'Only site admins can do that.')
  return user
}
