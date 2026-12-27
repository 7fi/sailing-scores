/** Teams, their regattas and rosters, and the team managers' roster and manager editing. */
import type { ManageRoster, TeamManagers } from '~~/shared/types/api'
import type { ManagerInput, RosterAddInput } from '~~/shared/validation/schemas'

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

/** Add existing sailors to a season's roster, or create a new sailor on it. */
export const addToRoster = (team: string, body: RosterAddInput) => $fetch(`${managePath(team)}/roster`, { method: 'POST', body })

export const removeFromRoster = (team: string, sailorId: number, season: string) =>
  $fetch(`${managePath(team)}/roster/${sailorId}`, { method: 'DELETE', query: { season } })

/** Make someone (by their account's email) a coach, captain or manager of the team. */
export const addTeamManager = (team: string, body: ManagerInput) => $fetch(`${managePath(team)}/managers`, { method: 'POST', body })

export const removeTeamManager = (team: string, userId: string) => $fetch(`${managePath(team)}/managers/${userId}`, { method: 'DELETE' })
