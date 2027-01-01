/** Enum values shared by the request schemas and the pages (kept apart from schemas.ts so pages don't bundle zod). */
export const REGATTA_TYPES = [
  'championship',
  'conference_championship',
  'intersectional',
  'two_conference',
  'conference',
  'promotional',
  'personal',
  'fundamental',
  'regional',
  'cross_regional',
  'showcase',
  'scrimmage',
] as const
/** People looked up or made at once for a roster. */
export const ROSTER_MAX = 150
/** What someone says they're here for after registering, or that they'd rather not. */
export const STARTED_AS = ['sailor', 'coach', 'spectator', 'skipped'] as const
export const MANAGER_ROLES = ['coach', 'captain', 'manager'] as const
/** Asking to manage a team: how long after a no before asking the same team again, how many can be open, and how many in 30 days. */
export const REQUEST_LIMITS = { waitDays: 30, open: 3, perMonth: 5 }
export const REQUEST_NOTE_MAX = 500
/** What a message from the contact page is. */
export const FEEDBACK_KINDS = ['bug', 'question', 'idea'] as const
export const FEEDBACK_MAX = 4000
export const TEAM_PENALTY_TYPES = ['MRP', 'PFD', 'LOP', 'GDQ', 'OTHER'] as const
/** On a team's record in team racing. Discretionary is techscore's word for wins a protest committee takes off (RRS D3.3(a)). */
export const TEAM_RECORD_PENALTY_TYPES = ['MRP', 'PFD', 'LOP', 'GDQ', 'Discretionary', 'OTHER'] as const
/** A round robin of some teams, a round for races added one by one, or a sail-off (a round robin that isn't in the records). */
export const TEAM_ROUND_KINDS = ['round_robin', 'races', 'sail_off'] as const
/** Kinds of event a team manager can add. Regattas are events too, but come from the site's regattas. */
export const HUB_EVENT_KINDS = ['practice', 'workout', 'meeting', 'travel', 'social', 'other'] as const
/** What people answer when a practice asks if they're going. */
export const RSVP_ANSWERS = ['going', 'maybe', 'not_going'] as const
export const PAIR_SEATS = ['skipper', 'crew'] as const
/** Who came to a practice: what a manager can say about each person. */
export const ATTENDANCE_MARKS = ['there', 'late', 'missed', 'excused'] as const
/** Cars for an event: none, everyone picks their own seat, or managers assign them. */
export const HUB_CAR_MODES = ['off', 'pick', 'assigned'] as const
/** Seats for passengers in one car. A bus is about as big as it gets. */
export const MAX_CAR_SEATS = 60
/** How many days before an event a car can leave. */
export const MAX_DAYS_EARLY = 3
export const MESSAGE_MAX = 4000
/** What the site can email someone about, each with its own switch. What they're called is in shared/utils/notifications.ts. */
export const NOTIFICATION_KINDS = ['my_results', 'followed_results', 'practices', 'rosters', 'claims', 'feedback'] as const
/** What people can be told on their devices: all of that, and what can't wait for an email. In the order of the settings. */
export const PUSH_KINDS = ['pings', 'messages', 'practices', 'changes', 'rosters', 'claims', 'feedback', 'my_results', 'followed_results'] as const
/** The ones people get unless they turn them off: those that ask something of them. The others wait until they're turned on. */
export const NOTIFICATIONS_ON_AT_FIRST: readonly (typeof PUSH_KINDS)[number][] = ['pings', 'messages', 'practices', 'changes', 'rosters', 'claims', 'feedback']
/** What someone's devices say about a channel: every message, only ones that ping them, or nothing. */
export const CHANNEL_LEVELS = ['all', 'pings', 'none'] as const
/** Sailors someone can follow without an account, in their browser. Each request about them sends the whole list. */
export const KEPT_FOLLOWS_MAX = 100
