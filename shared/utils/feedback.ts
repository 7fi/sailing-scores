import type { FEEDBACK_KINDS } from '../validation/constants'

export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]

export const FEEDBACK_LABELS: Record<FeedbackKind, string> = { bug: 'Something is broken', question: 'A question', idea: 'An idea' }
/** In a list, where there's less room. */
export const FEEDBACK_SHORT: Record<FeedbackKind, string> = { bug: 'Bug', question: 'Question', idea: 'Idea' }

export const DISCORD = 'https://discord.gg/RxVhg2aUQE'

/** A page of this site, as the contact form sends it: "/rankings/teams?view=graph". Nothing that could lead elsewhere. */
export const PAGE_PATTERN = /^\/(?![/\\])[^\s\\]*$/
export const PAGE_MAX = 500

/**
 * The page someone was on before the contact page, from what the browser knows about it, or null if that wasn't one of
 * ours. `token` goes: it's the key from a link in an email, for setting a new password or stopping emails.
 */
export function pageBefore(address: unknown, origin: string): string | null {
  if (typeof address !== 'string' || !address || !URL.canParse(address, origin)) return null
  const url = new URL(address, origin)
  if (url.origin !== origin || url.pathname === '/contact') return null
  url.searchParams.delete('token')
  const page = url.pathname + url.search
  return page.length <= PAGE_MAX && PAGE_PATTERN.test(page) ? page : null
}
