/**
 * This site's data about places from the weather search (Open-Meteo itself is in weather.ts):
 * venues and regattas near a place, and the places a user has saved.
 */
import type { PlaceNearby, SavedPlace } from '~~/shared/types/api'
import type { SavedPlaceInput } from '~~/shared/validation/schemas'
import type { Place } from './weather'

/** "lat,lon;lat,lon", the form /api/places/venue-counts takes. */
export const pointList = (points: { latitude: number; longitude: number }[]) =>
  points.map((p) => `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`).join(';')

/** How many venues are near each point, in the same order. */
export const venueCounts = (points: { latitude: number; longitude: number }[]) =>
  $fetch<number[]>('/api/places/venue-counts', { query: { at: pointList(points) } })

/** Venues, regattas, teams and sailors around a point. */
export const useNearby = (point: MaybeRefOrGetter<{ latitude: number; longitude: number }>) =>
  useFetch<PlaceNearby>('/api/places/nearby', {
    query: computed(() => ({ lat: toValue(point).latitude, lon: toValue(point).longitude })),
  })

/** The logged-in user's saved places, newest first. `enabled: false` (logged out) skips the request. */
export const useSavedPlaces = (enabled: MaybeRefOrGetter<boolean>) =>
  useFetch<SavedPlace[]>('/api/me/places', { immediate: toValue(enabled), default: () => [] })

export function savePlace(place: Place) {
  const body: SavedPlaceInput = {
    name: place.name,
    admin1: place.admin1,
    country: place.country,
    countryCode: place.countryCode?.toUpperCase() ?? null,
    latitude: place.latitude,
    longitude: place.longitude,
  }
  return $fetch(`/api/me/places/${place.id}`, { method: 'PUT', body })
}

export const removeSavedPlace = (id: number) => $fetch(`/api/me/places/${id}`, { method: 'DELETE' })
