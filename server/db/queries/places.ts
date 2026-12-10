/** Local data around a place from the weather search: venues within NEARBY_KM, and what's been sailed there. */
import type { NearbyVenue, PlaceNearby, TeamRef } from '../../../shared/types/api'
import { NEARBY_KM, boundingBox, distanceKm } from '../../../shared/utils/geo'
import { query } from '../../utils/db'
import { summariesByIds } from './regattas'
import { parseTeamRef, teamRefJson } from './teamRef'

export async function nearbyVenues(lat: number, lon: number, km = NEARBY_KM): Promise<(NearbyVenue & { id: number })[]> {
  const box = boundingBox(lat, lon, km)
  const rows = await query<{
    id: number
    slug: string
    name: string
    city: string | null
    state: string | null
    latitude: number
    longitude: number
    regatta_count: number
  }>(
    `SELECT v.id, v.slug, v.name, v.city, v.state, v.latitude, v.longitude,
            (SELECT COUNT(*) FROM regattas r WHERE r.venue_id = v.id) AS regatta_count
       FROM venues v
      WHERE v.latitude BETWEEN ? AND ? AND v.longitude BETWEEN ? AND ?`,
    [box.minLat, box.maxLat, box.minLon, box.maxLon],
  )
  return rows
    .map((v) => ({
      id: v.id,
      slug: v.slug,
      name: v.name,
      city: v.city,
      state: v.state,
      latitude: v.latitude,
      longitude: v.longitude,
      distanceKm: Math.round(distanceKm(lat, lon, v.latitude, v.longitude) * 10) / 10,
      regattaCount: v.regatta_count,
    }))
    .filter((v) => v.distanceKm <= km)
    .sort((a, b) => a.distanceKm - b.distanceKm)
}

export async function placeNearby(lat: number, lon: number): Promise<PlaceNearby> {
  const venues = await nearbyVenues(lat, lon)
  if (!venues.length) return { venues: [], upcoming: [], recent: [], teams: [], sailors: [] }
  const ids = venues.map((v) => v.id)
  const [upcoming, recent, teams, sailors] = await Promise.all([
    query<{ id: number }>(
      "SELECT id FROM regattas WHERE venue_id IN (?) AND status <> 'final' ORDER BY start_date, name LIMIT 8",
      [ids],
    ),
    query<{ id: number }>(
      "SELECT id FROM regattas WHERE venue_id IN (?) AND status = 'final' ORDER BY start_date DESC, name LIMIT 8",
      [ids],
    ),
    query<{ slug: string; school_name: string; regattas: number }>(
      `SELECT t.slug, t.school_name, COUNT(*) AS regattas
         FROM regatta_hosts h JOIN regattas r ON r.id = h.regatta_id JOIN teams t ON t.id = h.team_id
        WHERE r.venue_id IN (?)
        GROUP BY t.id ORDER BY regattas DESC, t.school_name LIMIT 12`,
      [ids],
    ),
    query<{ slug: string; first_name: string; last_name: string; team: TeamRef | string | null; regattas: number }>(
      `SELECT s.slug, s.first_name, s.last_name, IF(t.id IS NULL, NULL, ${teamRefJson('t')}) AS team,
              COUNT(DISTINCT ra.regatta_id) AS regattas
         FROM regattas r
         JOIN races ra ON ra.regatta_id = r.id
         JOIN rp_entries rp ON rp.race_id = ra.id
         JOIN sailors s ON s.id = rp.sailor_id
         LEFT JOIN teams t ON t.id = s.team_id
        WHERE r.venue_id IN (?)
        GROUP BY s.id ORDER BY regattas DESC, s.last_name, s.first_name LIMIT 10`,
      [ids],
    ),
  ])
  const summaries = await summariesByIds([...upcoming, ...recent].map((r) => r.id))
  return {
    venues: venues.map(({ id: _id, ...v }) => v),
    upcoming: upcoming.map((r) => summaries.get(r.id)!),
    recent: recent.map((r) => summaries.get(r.id)!),
    teams: teams.map((t) => ({ slug: t.slug, schoolName: t.school_name, regattas: t.regattas })),
    sailors: sailors.map((s) => ({
      slug: s.slug,
      name: `${s.first_name} ${s.last_name}`,
      team: parseTeamRef(s.team),
      regattas: s.regattas,
    })),
  }
}

/** How many venues lie within NEARBY_KM of each point (for the search results). */
export async function venueCounts(points: { lat: number; lon: number }[]): Promise<number[]> {
  const venues = await query<{ latitude: number; longitude: number }>(
    'SELECT latitude, longitude FROM venues WHERE latitude IS NOT NULL AND longitude IS NOT NULL',
  )
  return points.map((p) => venues.filter((v) => distanceKm(p.lat, p.lon, v.latitude, v.longitude) <= NEARBY_KM).length)
}
