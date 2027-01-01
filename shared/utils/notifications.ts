import type { NotificationChoices, NotificationKind, PushKind, Via } from '../types/api'
import { NOTIFICATION_KINDS, NOTIFICATIONS_ON_AT_FIRST, PUSH_KINDS } from '../validation/constants'

/** What each kind of notification is called, on the settings and unsubscribe pages and at the end of the emails themselves. */
export const NOTIFICATION_LABELS: Record<PushKind, { name: string; when: string }> = {
  pings: { name: 'Pings', when: 'Someone writes @ and your name, or @everyone.' },
  messages: { name: 'Chat messages', when: 'Any other message in a channel or chat you can read.' },
  practices: { name: 'Practices to answer', when: "Your team asks who's going. Again the day before, or when a manager reminds you, if you haven't said." },
  changes: { name: 'Changes and cancellations', when: "A practice or event you're on is moved or called off." },
  rosters: { name: 'Lineups and rosters', when: "You're put in a lineup or on the roster of a team event, or your place changes." },
  claims: { name: 'Claims and requests', when: 'Your sailor claim or request to manage a team is answered, or one is waiting for you to decide.' },
  feedback: { name: 'Messages to the site', when: 'Someone writes from the contact page. Only site admins get these.' },
  my_results: { name: 'Your results', when: 'A regatta you sailed is final. Needs your sailor profile linked to your account.' },
  followed_results: { name: 'Sailors you follow', when: 'A regatta they sailed is final.' },
}

export const isEmailKind = (kind: PushKind): kind is NotificationKind => (NOTIFICATION_KINDS as readonly string[]).includes(kind)

/**
 * What someone gets, from what they've turned on or off ('all' is the switch over all of them). `device`: a phone or
 * browser of theirs gets notifications. Nobody wants to hear everything twice, so what it gets is then only emailed to
 * those who chose that. Once it's gone, the emails come again by themselves.
 */
export function notificationChoices(chosen: { via: Via; kind: string; on: boolean }[], device: boolean): NotificationChoices {
  const choices = new Map(chosen.map((c) => [`${c.via}/${c.kind}`, c.on]))
  const pick = <K extends PushKind>(via: Via, kinds: readonly K[], atFirst: (kind: K) => boolean) => ({
    on: choices.get(`${via}/all`) ?? true,
    kinds: Object.fromEntries(kinds.map((k) => [k, choices.get(`${via}/${k}`) ?? atFirst(k)])) as Record<K, boolean>,
  })
  const push = pick('push', PUSH_KINDS, (k) => NOTIFICATIONS_ON_AT_FIRST.includes(k))
  const email = pick('email', NOTIFICATION_KINDS, (k) => NOTIFICATIONS_ON_AT_FIRST.includes(k) && !(device && push.on && push.kinds[k]))
  return { email, push }
}
