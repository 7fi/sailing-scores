/** Site admin: accounts and their roles, and merging sailors. Team roles go through addTeamManager in teams.ts. */
import type { AdminUser, DuplicateGroup, MergedSailor, MergeOutcome, MergePreview, SailorRecord } from '~~/shared/types/api'
import type { MergeInput } from '~~/shared/validation/schemas'

/** Accounts matching `q` (name or email), newest first. */
export const useAdminUsers = (q: MaybeRefOrGetter<string>) =>
  useFetch<{ users: AdminUser[]; total: number }>('/api/manage/users', { query: computed(() => ({ q: toValue(q) })) })

export const setSiteAdmin = (userId: string, admin: boolean) =>
  $fetch(`/api/manage/users/${userId}/admin`, { method: admin ? 'PUT' : 'DELETE' })

// ---------------------------------------------------------------- sailors with more than one record

/** Records that look like one person. */
export const useDuplicateSailors = () => useFetch<DuplicateGroup[]>('/api/manage/sailors/duplicates')

/** Merges made so far, latest first. */
export const useSailorMerges = () => useFetch<MergedSailor[]>('/api/manage/sailors/merges')

/** Sailors by name, or one by its slug. */
export const findSailorRecords = (q: string) => $fetch<SailorRecord[]>('/api/manage/sailors', { query: { q } })

export const previewMerge = (keep: string, merge: string) =>
  $fetch<MergePreview>('/api/manage/sailors/merges/preview', { query: { keep, merge } })

/** At most 20 at a time. */
export const mergeSailors = (merges: MergeInput['merges']) =>
  $fetch<MergeOutcome>('/api/manage/sailors/merges', { method: 'POST', body: { merges } })

export const undoMerge = (id: number) => $fetch(`/api/manage/sailors/merges/${id}`, { method: 'DELETE' })

/** Say sailors are different people, so they aren't suggested again, or take that back. */
export const setDistinct = (sailorIds: number[], distinct: boolean) =>
  $fetch('/api/manage/sailors/distinct', { method: 'PUT', body: { sailorIds, distinct } })
