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
