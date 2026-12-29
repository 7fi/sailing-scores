import { regattaStrengths } from '../db/queries/strength'

/** The same for ten minutes: it reads every race of the season, and changes when a regatta or the rankings do. */
export const seasonStrengths = defineCachedFunction((seasonId: number) => regattaStrengths(seasonId), {
  name: 'season-strengths',
  getKey: (seasonId: number) => String(seasonId),
  maxAge: 600,
  swr: false,
})
