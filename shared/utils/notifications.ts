import type { NotificationKind, NotificationSettings } from '../types/api'
import { NOTIFICATION_KINDS, NOTIFICATIONS_ON_AT_FIRST } from '../validation/constants'

/** What each kind of notification is called, on the settings and unsubscribe pages and at the end of the emails themselves. */
export const NOTIFICATION_LABELS: Record<NotificationKind, { name: string; when: string }> = {
  my_results: { name: 'Your results', when: 'A regatta you sailed is final. Needs your sailor profile linked to your account.' },
  followed_results: { name: 'Sailors you follow', when: 'A regatta they sailed is final.' },
  practices: { name: 'Practices to answer', when: "Your team asks who's going. Again the day before, or when a manager reminds you, if you haven't said." },
  rosters: { name: 'Team rosters', when: "You're put on the roster of a team event or regatta." },
  claims: { name: 'Claims and requests', when: 'Your sailor claim or request to manage a team is answered, or one is waiting for you to decide.' },
}

/** Which emails someone gets, from what they've turned on or off ('all' is the switch over all of them). */
export function notificationChoices(chosen: { kind: string; on: boolean }[]): Pick<NotificationSettings, 'on' | 'kinds'> {
  const choices = new Map(chosen.map((c) => [c.kind, c.on]))
  return {
    on: choices.get('all') ?? true,
    kinds: Object.fromEntries(
      NOTIFICATION_KINDS.map((k) => [k, choices.get(k) ?? NOTIFICATIONS_ON_AT_FIRST.includes(k)]),
    ) as Record<NotificationKind, boolean>,
  }
}
