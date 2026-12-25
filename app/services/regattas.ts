/** Public regatta results: the home page's weeks, standings, full scores and sailors. */

import type { MyBoat } from '~~/shared/types/api'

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
export const useRecentRegattas = () => useFetch('/api/regattas/recent')

export const useRegatta = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => path(r))

export const useFullScores = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/full-scores` as const)

/** Who sailed which races in each boat. */
export const useRegattaSailors = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/sailors` as const)

/** Which boat each team sails in each race. */
export const useRegattaRotation = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/rotation` as const)

/** The documents the host has posted, as links to techscore. */
export const useRegattaNotices = (r: MaybeRefOrGetter<RegattaKey>) => useFetch(() => `${path(r)}/notices` as const)

/** The signed-in sailor's boats at a regatta. Only asked for `when` someone who sails is signed in. */
export const useMyBoats = (r: MaybeRefOrGetter<RegattaKey>, when: boolean) =>
  useFetch<MyBoat[]>(() => `/api/me/regattas/${toValue(r).season}/${toValue(r).slug}/boats`, { immediate: when, default: () => [] })
