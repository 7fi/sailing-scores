import type { Me } from '~~/shared/types/api'
import { fetchMe } from '~/services/auth'

const anonymous = (): Me => ({ user: null, isAdmin: false, teams: [], sailor: null, claim: null, hubs: [], following: [], claimsWaiting: [], asked: [], requestsWaiting: [], feedbackWaiting: 0, canEmail: false, pushKey: null })

/** The signed-in user (user is null when signed out). Loaded once per page load by plugins/me.ts. */
export const useMe = () => useState<Me>('me', anonymous)

/** Re-read /api/me after signing in or out, or after a change to what the user manages. */
export async function refreshMe() {
  const me = useMe()
  me.value = await fetchMe().catch(anonymous)
}

/** How many sailor claims are waiting for the user, on every team they manage or on one. */
export const claimsWaiting = (me: Me, team?: string) =>
  me.claimsWaiting.filter((c) => !team || c.team === team).reduce((sum, c) => sum + c.count, 0)

/** The same for requests to manage a team. */
export const requestsWaiting = (me: Me, team?: string) =>
  me.requestsWaiting.filter((r) => !team || r.team === team).reduce((sum, r) => sum + r.count, 0)

/** Whether the user can make someone a coach of a team: its coaches and site admins (server/db/queries/teamRequests.ts). */
export const canMakeCoach = (me: Me, slug: string) => me.isAdmin || me.teams.some((t) => t.slug === slug && t.role === 'coach')

/** Whether the user can create regattas: admins and team managers. */
export const canCreateRegattas = (me: Me) => me.isAdmin || me.teams.length > 0

/** Whether the user can open a team's hub (shared/types/hub.ts). */
export const inHub = (me: Me, slug: string) => me.hubs.some((h) => h.slug === slug)

/**
 * The user's teams and where each one's private pages start: its hub, or for a manager whose hub is
 * off, the manage page (where it's turned on). Teams with a hub come first.
 */
export const myTeams = (me: Me) => [
  ...me.hubs.map((t) => ({ slug: t.slug, schoolName: t.schoolName, to: `/hub/${t.slug}` })),
  ...me.teams.filter((t) => !inHub(me, t.slug)).map((t) => ({ slug: t.slug, schoolName: t.schoolName, to: `/hub/${t.slug}/manage` })),
]

/** Whether the user can open a team's manage page. */
export const canManageTeam = (me: Me, slug: string) => me.isAdmin || me.teams.some((t) => t.slug === slug)
