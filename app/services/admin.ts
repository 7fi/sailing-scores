/** Site admin: accounts and their roles, merging sailors, and the season's schedule. Team roles go through addTeamManager in teams.ts. */
import type { AdminUser, DuplicateGroup, MergedSailor, MergeOutcome, MergePreview, SailorRecord } from '~~/shared/types/api'
import type { AdminSchedule } from '~~/shared/types/schedule'
import type { MergeInput, ScheduleJoinInput } from '~~/shared/validation/schemas'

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

// ---------------------------------------------------------------- the season's schedule

/** The last reading of it, with what wasn't sure to be matched right. */
export const useAdminSchedule = () => useFetch<AdminSchedule>('/api/manage/schedule')

/** Make one regatta of two. `gone` has to be one that's only here because of the schedule. */
export const joinRegattas = (body: ScheduleJoinInput) => $fetch('/api/manage/schedule/join', { method: 'POST', body })

/** Say two regattas are different, so they aren't suggested again. */
export const keepRegattasApart = (a: number, b: number) => $fetch('/api/manage/schedule/apart', { method: 'POST', body: { regattaIds: [a, b] } })

/** Say which regatta an event on a sheet is, or with null that it's one of its own. */
export const placeScheduleEvent = (eventId: number, regattaId: number | null) =>
  $fetch(`/api/manage/schedule/events/${eventId}`, { method: 'PUT', body: { regattaId } })
