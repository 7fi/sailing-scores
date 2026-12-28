/**
 * Profiles: a sailor's public profile, their stats, two sailors compared, the logged-in user's own details and home page feed, following,
 * and linking a sailing record to an account.
 */
import type { AccountOverview, ClaimToReview, Comparison, FollowedRecent, FollowingFeed, HomeFeed, MyProfile, PublicProfile, SailorRacing, SailorStats } from '~~/shared/types/api'
import type { MyProfileInput } from '~~/shared/validation/schemas'

/** An account that has claimed a sailor, or a sailor merged into another, answers with `redirect`: that sailor's slug. */
export const useProfile = (slug: MaybeRefOrGetter<string>) =>
  useFetch<{ profile: PublicProfile } | { redirect: string }>(() => `/api/profiles/${toValue(slug)}`)

export const useMyProfile = () => useFetch<MyProfile>('/api/me/profile')

export const updateMyProfile = (body: MyProfileInput) => $fetch<MyProfile>('/api/me/profile', { method: 'PUT', body })

/** Regattas you score in one season (undefined: the latest you score in). */
export const useAccountOverview = (season: MaybeRefOrGetter<string | undefined>) =>
  useFetch<AccountOverview>('/api/me/overview', { query: computed(() => ({ season: toValue(season) })) })

/** The home page's "For you" column. Keyed by user, so logging in or out loads the right one. */
export const useHomeFeed = (userId: MaybeRefOrGetter<string | undefined>) =>
  useFetch<HomeFeed>('/api/me/home', {
    key: () => `home-feed-${toValue(userId) ?? 'anon'}`,
    immediate: !!toValue(userId),
    watch: [() => toValue(userId)],
  })

/** The Following page. */
export const useFollowing = (today?: MaybeRefOrGetter<string | undefined>) =>
  useFetch<FollowingFeed>('/api/me/following', { query: computed(() => ({ today: toValue(today) })) })

/** Older regattas for the Following page: `skip` is the `next` of the page before. */
export const moreFollowedRecent = (skip: number, today?: string) =>
  $fetch<FollowedRecent>('/api/me/following/recent', { query: { skip, today } })

export const follow = (slug: string) => $fetch(`/api/me/following/${slug}`, { method: 'PUT' })

export const unfollow = (slug: string) => $fetch(`/api/me/following/${slug}`, { method: 'DELETE' })

/** Ask to link a sailor record to the account; a manager of the sailor's team decides. */
export const claimSailor = (slug: string) => $fetch('/api/me/claim', { method: 'POST', body: { sailor: slug } })

export const withdrawClaim = () => $fetch('/api/me/claim', { method: 'DELETE' })

/** Claims the user can decide, on every team they manage or on one. `enabled: false` when there are none to ask for. */
export const useClaims = (team: MaybeRefOrGetter<string | undefined>, enabled: boolean) =>
  useFetch<ClaimToReview[]>('/api/manage/claims', { query: computed(() => ({ team: toValue(team) })), immediate: enabled })

/** Team managers and site admins. */
export const decideClaim = (id: number, approve: boolean) => $fetch(`/api/manage/claims/${id}`, { method: 'POST', body: { approve } })

/** A sailor's current and recent regattas: who they sail with and how it's going. */
export const useSailorRacing = (slug: MaybeRefOrGetter<string>, today?: MaybeRefOrGetter<string | undefined>) =>
  useFetch<SailorRacing>(() => `/api/profiles/${toValue(slug)}/racing`, { query: computed(() => ({ today: toValue(today) })) })

/** How a sailor finishes, or did in the part of their races that `query` picks (?season=, ?venue= and so on). */
export const useSailorStats = (slug: MaybeRefOrGetter<string>, query: MaybeRefOrGetter<Record<string, unknown>>) =>
  useFetch<SailorStats | { redirect: string }>(() => `/api/profiles/${toValue(slug)}/stats`, { query: computed(() => toValue(query)) })

/** Two sailors side by side. `redirect` has both slugs if either is an old address. */
export const useComparison = (a: string, b: string) => useFetch<Comparison | { redirect: [string, string] }>(`/api/compare/${a}/${b}`)
