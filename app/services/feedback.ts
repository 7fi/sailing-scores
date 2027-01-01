/** Messages from the contact page: sending one, and for site admins reading them and saying they're done. */
import type { Feedback } from '~~/shared/types/api'
import type { FeedbackInput } from '~~/shared/validation/schemas'

export const sendFeedback = (body: FeedbackInput) => $fetch('/api/contact', { method: 'POST', body })

/** Those waiting, or those that are done. */
export const useFeedback = (done: MaybeRefOrGetter<boolean>) =>
  useFetch<Feedback[]>('/api/manage/feedback', { query: computed(() => ({ done: toValue(done) ? '1' : undefined })) })

export const setFeedbackDone = (id: number, done: boolean) => $fetch(`/api/manage/feedback/${id}`, { method: 'PUT', body: { done } })

export const deleteFeedback = (id: number) => $fetch(`/api/manage/feedback/${id}`, { method: 'DELETE' })
