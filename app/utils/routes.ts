/** Season slugs look like f25 or s26. Anything else under /[season] is a 404. */
export const SEASON_PATTERN = /^[fs]\d{2}$/

export const isSeasonSlug = (value: unknown) => typeof value === 'string' && SEASON_PATTERN.test(value)

/** Where to go after logging in: a path on this site from `?next=`, else the user's profile. */
export const safeNext = (value: unknown) =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : '/profile'
