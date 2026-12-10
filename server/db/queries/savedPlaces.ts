/** Places from the weather search that a user has saved. Private to their owner. */
import type { SavedPlace } from '../../../shared/types/api'
import type { SavedPlaceInput } from '../../../shared/validation/schemas'
import { fail } from '../../utils/http'
import { query, queryOne } from '../../utils/db'

/** Enough for anyone's home waters and travel; keeps one account from filling the table. */
export const MAX_SAVED_PLACES = 100

interface Row {
  place_id: number
  name: string
  admin1: string | null
  country: string | null
  country_code: string | null
  latitude: string | number
  longitude: string | number
  created_at: Date | string
}

const toSavedPlace = (r: Row): SavedPlace => ({
  id: r.place_id,
  name: r.name,
  admin1: r.admin1,
  country: r.country,
  countryCode: r.country_code,
  latitude: Number(r.latitude),
  longitude: Number(r.longitude),
  savedAt: new Date(r.created_at).toISOString(),
})

/** Newest first. */
export async function listSavedPlaces(userId: string, limit = MAX_SAVED_PLACES): Promise<SavedPlace[]> {
  const rows = await query<Row>(
    `SELECT place_id, name, admin1, country, country_code, latitude, longitude, created_at
       FROM saved_places WHERE user_id = ? ORDER BY created_at DESC, name LIMIT ?`,
    [userId, limit],
  )
  return rows.map(toSavedPlace)
}

/** Save a place, or refresh the copy of its name and position if it's already saved. */
export async function savePlace(userId: string, placeId: number, input: SavedPlaceInput): Promise<void> {
  const existing = await queryOne<{ n: number; saved: number }>(
    'SELECT COUNT(*) AS n, COALESCE(SUM(place_id = ?), 0) AS saved FROM saved_places WHERE user_id = ?',
    [placeId, userId],
  )
  if (!Number(existing?.saved) && Number(existing?.n) >= MAX_SAVED_PLACES) {
    fail(400, `You can save up to ${MAX_SAVED_PLACES} places. Remove one from your profile first.`)
  }
  await query(
    `INSERT INTO saved_places (user_id, place_id, name, admin1, country, country_code, latitude, longitude)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE name = VALUES(name), admin1 = VALUES(admin1), country = VALUES(country),
       country_code = VALUES(country_code), latitude = VALUES(latitude), longitude = VALUES(longitude)`,
    [userId, placeId, input.name, input.admin1, input.country, input.countryCode, input.latitude, input.longitude],
  )
}

export async function removeSavedPlace(userId: string, placeId: number): Promise<void> {
  await query('DELETE FROM saved_places WHERE user_id = ? AND place_id = ?', [userId, placeId])
}
