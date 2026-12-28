/** Teams, their regattas and rosters, the team managers' roster and manager editing, and asking to be one. */
import type { ManageRoster, RosterReview, TeamManagers, TeamRef, TeamRequest } from '~~/shared/types/api'
import type { ManagerInput, RosterAddInput, RosterReviewInput, TeamRequestInput } from '~~/shared/validation/schemas'

/** `?season=` when one is chosen; otherwise the API uses the current season. */
const seasonQuery = (season: MaybeRefOrGetter<string | undefined>) =>
  computed(() => {
    const s = toValue(season)
    return s ? { season: s } : {}
  })
const managePath = (team: string) => `/api/manage/teams/${team}`

export const useTeams = () => useFetch('/api/teams')

/** A team's regattas in one season. */
export const useTeam = (slug: MaybeRefOrGetter<string>, season: MaybeRefOrGetter<string | undefined>) =>
  useFetch(() => `/api/teams/${toValue(slug)}`, { query: seasonQuery(season) })

/** A team's sailors and rankings: now, in one season, or as they were on the day of a past ranking. */
export const useTeamRoster = (
  slug: MaybeRefOrGetter<string>,
  season: MaybeRefOrGetter<string | undefined>,
  day: MaybeRefOrGetter<string | undefined>,
) => useFetch(() => `/api/teams/${toValue(slug)}/roster` as const, { query: computed(() => ({ season: toValue(season), day: toValue(day) })) })

/** The same for a team that's picked on the page, asked for once it is. */
export const usePickedRoster = (team: Ref<TeamRef | undefined>) =>
  useAsyncData('picked-roster', () => (team.value ? $fetch(`/api/teams/${team.value.slug}/roster` as const) : Promise.resolve(null)), { immediate: false, watch: [team] })

export interface ManagedTeam {
  slug: string
  schoolName: string
  nickname: string
  city: string | null
  state: string | null
  conference: { abbreviation: string; name: string } | null
}

/** The roster editor for one season, with the team's other sailors to add. */
export const useManagedRoster = (slug: MaybeRefOrGetter<string>, season: MaybeRefOrGetter<string | undefined>) =>
  useFetch<ManageRoster & { team: ManagedTeam }>(() => `${managePath(toValue(slug))}/roster`, { query: seasonQuery(season) })

export const useTeamManagers = (slug: MaybeRefOrGetter<string>) =>
  useFetch<TeamManagers>(() => `${managePath(toValue(slug))}/managers`)

/** Who a list of names could be. Saves nothing. */
export const reviewRoster = (team: string, body: RosterReviewInput) => $fetch<RosterReview>(`${managePath(team)}/roster/review`, { method: 'POST', body })

/** Add sailors to a season's roster, and people who don't have a record yet. */
export const addToRoster = (team: string, body: RosterAddInput) =>
  $fetch<{ added: number; created: number }>(`${managePath(team)}/roster`, { method: 'POST', body })

export const removeFromRoster = (team: string, sailorId: number, season: string) =>
  $fetch(`${managePath(team)}/roster/${sailorId}`, { method: 'DELETE', query: { season } })

/** Make someone (by their account's email) a coach, captain or manager of the team. */
export const addTeamManager = (team: string, body: ManagerInput) => $fetch(`${managePath(team)}/managers`, { method: 'POST', body })

export const removeTeamManager = (team: string, userId: string) => $fetch(`${managePath(team)}/managers/${userId}`, { method: 'DELETE' })

/** Asking to manage a team, and deciding who may (server/db/queries/teamRequests.ts). */
export const askToManage = (body: TeamRequestInput) => $fetch('/api/me/team-requests', { method: 'POST', body })

export const withdrawTeamRequest = (team: string) => $fetch(`/api/me/team-requests/${team}`, { method: 'DELETE' })

export const useTeamRequests = (team: MaybeRefOrGetter<string | undefined>, enabled: boolean) =>
  useFetch<TeamRequest[]>('/api/manage/team-requests', { query: computed(() => ({ team: toValue(team) })), immediate: enabled })

export const decideTeamRequest = (id: number, approve: boolean) => $fetch(`/api/manage/team-requests/${id}`, { method: 'POST', body: { approve } })
