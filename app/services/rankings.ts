/** The rankings, and where a sailor stands on them. (A team's come with its roster: teams.ts.) */
import type { RankingPage, SailorRankings } from '~~/shared/types/api'
import type { RankingList } from '~~/shared/utils/rankings'

/** One ranking, as of the latest day or the one asked for. */
export const useRanking = (list: MaybeRefOrGetter<RankingList>, day: MaybeRefOrGetter<string | undefined>) =>
  useFetch<RankingPage>(() => `/api/rankings/${toValue(list)}`, { query: computed(() => ({ day: toValue(day) })) })

/** Where a sailor stands, every ranking they've been in, and what each regatta did to their rating. */
export const useSailorRankings = (slug: MaybeRefOrGetter<string>) =>
  useFetch<SailorRankings>(() => `/api/profiles/${toValue(slug)}/rankings`)
