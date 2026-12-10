/** Site admin: accounts and their roles. Team roles go through addTeamManager in teams.ts. */
import type { AdminUser } from '~~/shared/types/api'

/** Accounts matching `q` (name or email), newest first. */
export const useAdminUsers = (q: MaybeRefOrGetter<string>) =>
  useFetch<{ users: AdminUser[]; total: number }>('/api/manage/users', { query: computed(() => ({ q: toValue(q) })) })

export const setSiteAdmin = (userId: string, admin: boolean) =>
  $fetch(`/api/manage/users/${userId}/admin`, { method: admin ? 'PUT' : 'DELETE' })
