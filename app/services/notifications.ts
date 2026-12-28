/** Email notifications: which ones the user gets, confirming their address, and unsubscribe links. */
import type { NotificationSettings, UnsubscribeLink } from '~~/shared/types/api'
import type { NotificationInput } from '~~/shared/validation/schemas'

export const useNotificationSettings = () => useFetch<NotificationSettings>('/api/me/notifications')

export const setNotification = (body: NotificationInput) => $fetch<NotificationSettings>('/api/me/notifications', { method: 'PUT', body })

/** Send another link to confirm the user's address. */
export const sendConfirmation = () => $fetch('/api/me/confirm-email', { method: 'POST' })

export const useUnsubscribeLink = (token: string) => useFetch<UnsubscribeLink>('/api/unsubscribe', { query: { token } })

/** Turn off what the link is for, or everything. Needs no login. */
export const unsubscribe = (token: string, all: boolean) =>
  $fetch('/unsubscribe', { method: 'POST', query: { token, ...(all ? { all: '1' } : {}) } })
