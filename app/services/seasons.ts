/** Seasons and their schedules. */
import type { SeasonInput } from '~~/shared/validation/schemas'

export const useSeasons = () => useFetch('/api/seasons')

/** One season's regattas, by week. */
export const useSeason = (slug: MaybeRefOrGetter<string>) => useFetch(() => `/api/seasons/${toValue(slug)}`)

/** Site admins only. */
export const createSeason = (body: SeasonInput) => $fetch('/api/manage/seasons', { method: 'POST', body })
