/** The rankings, and where a team or sailor stands on them. */
import type { RankingPage, SailorRankings } from '~~/shared/types/api'
import type { RankingList } from '~~/shared/utils/rankings'

/** One ranking, as of the latest day or the one asked for. */
export const useRanking = (list: MaybeRefOrGetter<RankingList>, day: MaybeRefOrGetter<string | undefined>) =>
  useFetch<RankingPage>(() => `/api/rankings/${toValue(list)}`, { query: computed(() => ({ day: toValue(day) })) })

/** A team and its sailors, as of the latest day or the one asked for. */
export const useTeamRankings = (slug: MaybeRefOrGetter<string>, day: MaybeRefOrGetter<string | undefined>) =>
  useFetch(() => `/api/teams/${toValue(slug)}/rankings` as const, { query: computed(() => ({ day: toValue(day) })) })

export const useSailorRankings = (slug: MaybeRefOrGetter<string>) =>
  useFetch<SailorRankings>(() => `/api/profiles/${toValue(slug)}/rankings`)
