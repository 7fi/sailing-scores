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
export const MANAGER_ROLES = ['coach', 'captain', 'manager'] as const
export const TEAM_PENALTY_TYPES = ['MRP', 'PFD', 'LOP', 'GDQ', 'OTHER'] as const
/** Kinds of event a team manager can add. Regattas are events too, but come from the site's regattas. */
export const HUB_EVENT_KINDS = ['practice', 'workout', 'meeting', 'travel', 'social', 'other'] as const
/** What people answer when a practice asks if they're going. */
export const RSVP_ANSWERS = ['going', 'maybe', 'not_going'] as const
export const PAIR_SEATS = ['skipper', 'crew'] as const
export const MESSAGE_MAX = 4000
/** What the site can email someone about, each with its own switch. What they're called is in shared/utils/notifications.ts. */
export const NOTIFICATION_KINDS = ['my_results', 'followed_results', 'practices', 'rosters', 'claims'] as const
