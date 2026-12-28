/**
 * Running a regatta: details, teams, scorers, races, penalties and RP, for its scorers, the
 * managers of its teams, and site admins. Every write rescores the regatta on the server.
 */
import type { ManageEntrySailors, ManageOptions, ManageRegatta, ManageRp } from '~~/shared/types/api'
import type { EntryRpMissing } from '~~/shared/types/lineup'
import type { PenaltyInput, RaceInput, RegattaInput, RotationInput, RpInput } from '~~/shared/validation/schemas'
import type { RegattaKey } from './regattas'

const path = (r: RegattaKey) => `/api/manage/regattas/${r.season}/${r.slug}`

/** Teams, venues and boats to choose from in the regatta forms. */
export const useManageOptions = () => useFetch<ManageOptions>('/api/manage/options')

export const useManagedRegatta = (r: MaybeRefOrGetter<RegattaKey>) => useFetch<ManageRegatta>(() => path(toValue(r)))

/**
 * Whether the user may manage the regatta, asked from the browser only so the public pages stay
 * cacheable. `enabled: false` skips the request (logged out, or already on a manage page).
 */
export const useRegattaAccess = (r: MaybeRefOrGetter<RegattaKey>, enabled: boolean) =>
  useFetch<{ manage: boolean }>(() => `${path(toValue(r))}/access`, { server: false, lazy: true, immediate: enabled, watch: false })

/** Team managers and site admins. Resolves to the new regatta's address. */
export const createRegatta = (body: RegattaInput) => $fetch<RegattaKey>('/api/manage/regattas', { method: 'POST', body })

export const updateRegatta = (r: RegattaKey, body: RegattaInput) => $fetch(path(r), { method: 'PUT', body })

export const deleteRegatta = (r: RegattaKey) => $fetch(path(r), { method: 'DELETE' })

/** Finalize (locks scores, teams and RP), or reopen (site admins). */
export const setRegattaFinal = (r: RegattaKey, final: boolean) => $fetch(`${path(r)}/status`, { method: 'POST', body: { final } })

export const addEntry = (r: RegattaKey, teamId: number) => $fetch(`${path(r)}/entries`, { method: 'POST', body: { teamId } })

export const removeEntry = (r: RegattaKey, entryId: number) => $fetch(`${path(r)}/entries/${entryId}`, { method: 'DELETE' })

/** The sailors at a singlehanded regatta: the entries the user may name one for, and who can sail for them. */
export const useEntrySailors = (r: MaybeRefOrGetter<RegattaKey>) =>
  useFetch<ManageEntrySailors>(() => `${path(toValue(r))}/entries/sailors`)

/** Say who an entry is. The RP for the races already sailed follows. */
export const setEntrySailor = (r: RegattaKey, entryId: number, sailorId: number | null) =>
  $fetch(`${path(r)}/entries/${entryId}/sailor`, { method: 'PUT', body: { sailorId } })

export const addScorer = (r: RegattaKey, email: string) => $fetch(`${path(r)}/scorers`, { method: 'POST', body: { email } })

export const removeScorer = (r: RegattaKey, userId: string) => $fetch(`${path(r)}/scorers/${userId}`, { method: 'DELETE' })

/**
 * Create or replace one race's finishes (every division's, in combined scoring). Gives up after 20 seconds,
 * since a weak signal on the water can leave a request hanging. Saving the same finishes twice does no harm.
 */
export const saveRace = (r: RegattaKey, body: RaceInput) => $fetch(`${path(r)}/races`, { method: 'PUT', body, timeout: 20_000, retry: 0 })

/** Delete a race; without a division, the race in every division (combined scoring). */
export const deleteRace = (r: RegattaKey, race: { number: number; division?: string }) =>
  $fetch(`${path(r)}/races`, { method: 'DELETE', query: race })

/** Replace the sail rotation (style, races per set, first sails). Scores don't change. */
export const saveRotation = (r: RegattaKey, body: RotationInput) => $fetch(`${path(r)}/rotation`, { method: 'PUT', body })

export const addPenalty = (r: RegattaKey, body: PenaltyInput) => $fetch(`${path(r)}/penalties`, { method: 'POST', body })

export const removePenalty = (r: RegattaKey, id: number) => $fetch(`${path(r)}/penalties/${id}`, { method: 'DELETE' })

/** One entry's RP. Not requested while `entryId` is undefined. */
export const useEntryRp = (r: MaybeRefOrGetter<RegattaKey>, entryId: MaybeRefOrGetter<number | undefined>) =>
  useFetch<ManageRp>(() => `${path(toValue(r))}/rp/${toValue(entryId)}`, { immediate: toValue(entryId) != null })

/** The teams whose RP misses someone. For scorers. */
export const useRpMissing = (r: MaybeRefOrGetter<RegattaKey>) => useFetch<{ missing: EntryRpMissing[] }>(() => `${path(toValue(r))}/rp`)
export const fetchRpMissing = (r: RegattaKey) => $fetch<{ missing: EntryRpMissing[] }>(`${path(r)}/rp`)

export const saveEntryRp = (r: RegattaKey, entryId: number, body: RpInput) =>
  $fetch(`${path(r)}/rp/${entryId}`, { method: 'PUT', body })
