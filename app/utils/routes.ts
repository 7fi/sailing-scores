/** Season slugs look like f25 or s26. Anything else under /[season] is a 404. */
export const SEASON_PATTERN = /^[fs]\d{2}$/

export const isSeasonSlug = (value: unknown) => typeof value === 'string' && SEASON_PATTERN.test(value)

/** The `?season=` of the current page, to keep on a link to another page about the same team. */
export const seasonQuery = (query: Record<string, unknown>) => (typeof query.season === 'string' ? { season: query.season } : {})

/** Where to go after logging in: a path on this site from `?next=`, else the user's profile. */
export const safeNext = (value: unknown, otherwise = '/profile') =>
  typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.startsWith('/\\') ? value : otherwise
