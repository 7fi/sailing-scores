/** Notifications: which emails the user gets, confirming their address and unsubscribe links, and this browser's own. */
import type { NotificationSettings, UnsubscribeLink } from '~~/shared/types/api'
import type { NotificationInput, PushDeviceInput } from '~~/shared/validation/schemas'

export const useNotificationSettings = () => useFetch<NotificationSettings>('/api/me/notifications')

export const setNotification = (body: NotificationInput) => $fetch<NotificationSettings>('/api/me/notifications', { method: 'PUT', body })

/** Send another link to confirm the user's address. */
export const sendConfirmation = () => $fetch('/api/me/confirm-email', { method: 'POST' })

export const useUnsubscribeLink = (token: string) => useFetch<UnsubscribeLink>('/api/unsubscribe', { query: { token } })

/** Turn off what the link is for, or everything. Needs no login. */
export const unsubscribe = (token: string, all: boolean) =>
  $fetch('/unsubscribe', { method: 'POST', query: { token, ...(all ? { all: '1' } : {}) } })

/** Send this browser notifications. `first`: they were just turned on, so it gets one right away. */
export const saveDevice = (subscription: PushSubscription, first: boolean) =>
  $fetch('/api/me/push', { method: 'PUT', body: { ...subscription.toJSON(), first } as PushDeviceInput })

/** Stop sending this browser notifications. */
export const forgetDevice = () => $fetch('/api/me/push', { method: 'DELETE' })
