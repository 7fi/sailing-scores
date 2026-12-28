/** ICSA's conferences and national championships, and the addresses of their pages. */
export const CONFERENCES = ['MAISA', 'MCSA', 'NEISA', 'NWICSA', 'PCCSC', 'SAISA', 'SEISA'] as const
export type Conference = (typeof CONFERENCES)[number]
/** So many places each. */
export type ConferencePlaces = Partial<Record<Conference, number>>

/** In the order they're sailed. */
export const CHAMPIONSHIPS = [
  { key: 'sloop', name: 'Sloop (Kennedy Cup)', term: 'f' },
  { key: 'open-singlehanded', name: 'Open Singlehanded', term: 'f' },
  { key: 'womens-singlehanded', name: "Women's Singlehanded", term: 'f' },
  { key: 'match-race', name: 'Match Race', term: 'f' },
  { key: 'open-team-race', name: 'Open Team Race', term: 's' },
  { key: 'womens-team-race', name: "Women's Team Race", term: 's' },
  { key: 'womens-fleet-race', name: "Women's Fleet Race", term: 's' },
  { key: 'open-fleet-race', name: 'Open Fleet Race', term: 's' },
] as const
export type ChampionshipKey = (typeof CHAMPIONSHIPS)[number]['key']
export const CHAMPIONSHIP_KEYS = CHAMPIONSHIPS.map((c) => c.key) as [ChampionshipKey, ...ChampionshipKey[]]

/** "2026-27", the way a school year is written in addresses. */
export const yearSlug = (year: number) => `${year}-${String((year + 1) % 100).padStart(2, '0')}`

/** The fall year of an address's "2026-27", or null when it isn't one. */
export function parseYearSlug(slug: string): number | null {
  const year = Number(slug.match(/^(20\d\d)-\d\d$/)?.[1])
  return year && yearSlug(year) === slug ? year : null
}

/** Where to read about a championship. */
export const championshipPath = (year: number, key?: ChampionshipKey) => `/championships/${yearSlug(year)}${key ? `#${key}` : ''}`
