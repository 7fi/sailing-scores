/** Search: this site's own regattas, teams, sailors and venues. */
import type { SearchKind, SearchResults } from '~~/shared/types/api'

/** Regattas, teams, sailors and venues matching `q`: the first few of each, or many more of `all`. */
export const useSiteSearch = (q: MaybeRefOrGetter<string>, all: MaybeRefOrGetter<SearchKind | undefined>) =>
  useFetch<SearchResults>('/api/search', { query: computed(() => ({ q: toValue(q), all: toValue(all) })) })

/** The same with teams, for picking either. */
export const findSailorsAndTeams = (q: string) => $fetch<Pick<SearchResults, 'sailors' | 'teams'>>('/api/search', { query: { q } })

/** The first few sailors matching `q`, for picking one. */
export const findSailors = async (q: string) => (await $fetch<SearchResults>('/api/search', { query: { q } })).sailors
