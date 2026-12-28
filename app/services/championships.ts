/** The national championships: who's in them and how. */
import { yearSlug } from '~~/shared/championships/names'
import type { ChampionshipYear, ManageChampionships } from '~~/shared/types/api'
import type { ChampionshipCorrectionInput } from '~~/shared/validation/schemas'

/** One school year's ("2026-27"), by default the one in progress or the latest. */
export const useChampionships = (year: MaybeRefOrGetter<string | undefined>) =>
  useFetch<ChampionshipYear>('/api/championships', { query: computed(() => ({ year: toValue(year) })) })

/** Site admins only, as are the rest: the year with what's been put right in it, never an old copy. */
export const manageChampionships = (year: number) => $fetch<ManageChampionships>('/api/manage/championships', { query: { year: yearSlug(year) } })

export const saveChampionshipCorrection = (body: ChampionshipCorrectionInput) =>
  $fetch('/api/manage/championships/corrections', { method: 'PUT', body })

export const removeChampionshipCorrection = (id: number) => $fetch(`/api/manage/championships/corrections/${id}`, { method: 'DELETE' })
