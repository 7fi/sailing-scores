/** Venues: the list with its map, one venue's regattas, and correcting a venue's position. */
import type { RegattaSummary, VenueDetails, VenueListItem } from '~~/shared/types/api'
import type { VenueLocationInput } from '~~/shared/validation/schemas'

export const useVenues = () => useFetch<VenueListItem[]>('/api/venues')

export const useVenue = (slug: MaybeRefOrGetter<string>) =>
  useFetch<{ venue: VenueDetails; regattas: RegattaSummary[]; coming: RegattaSummary[] }>(() => `/api/venues/${toValue(slug)}`)

/** Site admins only. Resolves to the position as saved. */
export const setVenueLocation = (slug: string, body: VenueLocationInput) =>
  $fetch<VenueLocationInput>(`/api/manage/venues/${slug}`, { method: 'PUT', body })
