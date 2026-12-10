/**
 * The search page: places from Open-Meteo's geocoding (ranked with this site's venue counts),
 * and this site's own regattas, teams, sailors and venues.
 */
import { venueCounts } from './places'
import { searchPlaces, type Place } from './weather'

/** Regattas, teams, sailors and venues matching `q`. */
export const useSiteSearch = (q: MaybeRefOrGetter<string>) => useFetch('/api/search', { query: computed(() => ({ q: toValue(q) })) })

/**
 * Open-Meteo ranks matches by population, so "Newport" puts Newport, Wales ahead of Newport, RI.
 * Take its top 20, count this site's venues within 25 km of each, and list places people sail from
 * first, keeping Open-Meteo's order within each group. Null if Open-Meteo isn't answering.
 */
export async function findSailingPlaces(term: string, limit = 10): Promise<{ place: Place; venues: number | null }[] | null> {
  const found = await searchPlaces(term, 20).catch(() => null)
  if (!found?.length) return found && []
  const counts = await venueCounts(found).catch(() => null)
  return found
    .map((place, i) => ({ place, venues: counts?.[i] ?? null }))
    .sort((a, b) => Number(!!b.venues) - Number(!!a.venues))
    .slice(0, limit)
}
