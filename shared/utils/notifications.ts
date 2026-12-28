import type { NotificationKind } from '../types/api'

/** What each kind of notification is called, on the settings and unsubscribe pages and at the end of the emails themselves. */
export const NOTIFICATION_LABELS: Record<NotificationKind, { name: string; when: string }> = {
  my_results: { name: 'Your results', when: 'A regatta you sailed is final. Needs your sailor profile linked to your account.' },
  followed_results: { name: 'Sailors you follow', when: 'A regatta they sailed is final.' },
  practices: { name: 'Practices to answer', when: "Your team asks who's going. Again the day before, or when a manager reminds you, if you haven't said." },
  rosters: { name: 'Team rosters', when: "You're put on the roster of a team event or regatta." },
  claims: { name: 'Sailor claims', when: 'Your claim is approved or declined, or one is waiting for you as a team manager.' },
}
