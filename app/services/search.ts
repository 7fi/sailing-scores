/** The search page: this site's own regattas, teams, sailors and venues. */

/** Regattas, teams, sailors and venues matching `q`. */
export const useSiteSearch = (q: MaybeRefOrGetter<string>) => useFetch('/api/search', { query: computed(() => ({ q: toValue(q) })) })
