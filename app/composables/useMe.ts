import type { Me } from '~~/shared/types/api'
import { fetchMe } from '~/services/auth'

const anonymous = (): Me => ({ user: null, profileSlug: null, isAdmin: false, teams: [], sailor: null, claim: null, hubs: [] })

/** The signed-in user (user is null when signed out). Loaded once per page load by plugins/me.ts. */
export const useMe = () => useState<Me>('me', anonymous)

/** Re-read /api/me after signing in or out, or after a change to what the user manages. */
export async function refreshMe() {
  const me = useMe()
  me.value = await fetchMe().catch(anonymous)
}

/** Whether the user can create regattas: admins and team managers. */
export const canCreateRegattas = (me: Me) => me.isAdmin || me.teams.length > 0

/** Whether the user can open a team's manage page. */
export const canManageTeam = (me: Me, slug: string) => me.isAdmin || me.teams.some((t) => t.slug === slug)
