/** Public regatta results: the home page's weeks, standings, full scores and sailors. */

import type { FollowedBoat, ForKept, MyBoat } from '~~/shared/types/api'

/** A regatta's address: /{season}/{slug}. */
export interface RegattaKey {
  season: string
  slug: string
}

const path = (r: MaybeRefOrGetter<RegattaKey>) => {
  const { season, slug } = toValue(r)
  return `/api/regattas/${season}/${slug}` as const
}

/** This week's and next week's regattas, with the site's totals. */
export const useRecentRegattas = () => useFetch('/api/regattas/recent', keepWhatsThere(() => 'recent-regattas'))

export const useRegatta = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => path(r), keepWhatsThere(() => path(r)))

export const useFullScores = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/full-scores` as const, keepWhatsThere(() => `${path(r)}/full-scores`))

/** Who sailed which races in each boat. */
export const useRegattaSailors = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/sailors` as const)

/** Which boat each team sails in each race. */
export const useRegattaRotation = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/rotation` as const, keepWhatsThere(() => `${path(r)}/rotation`))

/** The documents the host has posted, as links to techscore. */
export const useRegattaNotices = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/notices` as const, keepWhatsThere(() => `${path(r)}/notices`))

/** How the same event went in other years. */
export const useRegattaHistory = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/history` as const, keepWhatsThere(() => `${path(r)}/history`))

/** What stood out at a championship. */
export const useRegattaStats = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/stats` as const, keepWhatsThere(() => `${path(r)}/stats`))

/** The signed-in sailor's boats at a regatta. Only asked for `when` someone who sails is signed in. */
export const useMyBoats = (r: MaybeRefOrGetter<RegattaKey>, when: boolean) =>
  useFetch<MyBoat[]>(() => `/api/me/regattas/${toValue(r).season}/${toValue(r).slug}/boats`, { immediate: when, default: () => [] })

/** The boats the signed-in user follows someone in. */
export const followedBoats = ({ season, slug }: RegattaKey) =>
  $fetch<{ boats: FollowedBoat[] }>(`/api/me/regattas/${season}/${slug}/followed`)

/** The same without an account, for the sailors followed in this browser. No cookies go along (see profiles.ts). */
export const keptBoats = ({ season, slug }: RegattaKey, sailors: string[]) =>
  $fetch<ForKept<{ boats: FollowedBoat[] }>>(`/api/following/regattas/${season}/${slug}`, { method: 'POST', body: { sailors }, credentials: 'omit' })
