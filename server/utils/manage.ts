import type { H3Event } from 'h3'
import { canManageTeam, isSiteAdmin, regattaAccess } from '../db/queries/access'
import { TEAM_RACING_MESSAGE, isFleetRacing, regattaBySlug } from '../db/queries/manageRegattas'
import { findTeam } from '../db/queries/teams'

/**
 * The signed-in user, the regatta from /api/manage/regattas/[season]/[slug] and what they may do.
 * `need`: 'score' for details, entries, finishes and penalties; 'any' to read the manage pages,
 * which RP-only users can open too. Nobody can manage team racing, which isn't scored here.
 */
export async function regattaContext(event: H3Event, need: 'score' | 'any' = 'score') {
  const user = await requireUser(event)
  const row = await regattaBySlug(requireParam(event, 'season'), requireParam(event, 'slug'))
  if (!isFleetRacing(row)) fail(409, TEAM_RACING_MESSAGE)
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

export async function requireAdmin(event: H3Event) {
  const user = await requireUser(event)
  if (!(await isSiteAdmin(user.id))) fail(403, 'Only site admins can do that.')
  return user
}
