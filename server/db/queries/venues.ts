import { query, queryOne } from '../../utils/db'
import type { RegattaStatus, VenueListItem, VenueRegattaRef } from '../../../shared/types/api'
import type { VenueRow } from '../types'

export function findVenue(slug: string) {
  return queryOne<VenueRow>(
    'SELECT id, slug, name, address, city, state, latitude, longitude FROM venues WHERE slug = ?',
    [slug],
  )
}

/** Every venue, by name, with its regatta count, top host, and last and next regattas. */
export async function listVenues(): Promise<VenueListItem[]> {
  const [venues, regattas, hosts] = await Promise.all([
    query<Pick<VenueRow, 'id' | 'slug' | 'name' | 'city' | 'state' | 'latitude' | 'longitude'>>(
      'SELECT id, slug, name, city, state, latitude, longitude FROM venues ORDER BY name',
    ),
    // Oldest first, so the last final and the first unfinished regatta per venue fall out in one pass.
    query<{ venue_id: number; season: string; slug: string; name: string; start_date: string; end_date: string; status: RegattaStatus }>(
      `SELECT r.venue_id, s.slug AS season, r.slug, r.name, r.start_date, r.end_date, r.status
         FROM regattas r JOIN seasons s ON s.id = r.season_id
        WHERE r.venue_id IS NOT NULL AND r.hidden_at IS NULL
        ORDER BY r.start_date, r.name`,
    ),
    query<{ venue_id: number; slug: string; school_name: string }>(
      `SELECT r.venue_id, t.slug, t.school_name, COUNT(*) AS n
         FROM regatta_hosts h JOIN regattas r ON r.id = h.regatta_id JOIN teams t ON t.id = h.team_id
        WHERE r.venue_id IS NOT NULL AND r.status <> 'scheduled'
        GROUP BY r.venue_id, t.id
        ORDER BY n DESC, t.school_name`,
    ),
  ])
  const ref = (r: (typeof regattas)[number]): VenueRegattaRef => ({
    season: r.season,
    slug: r.slug,
    name: r.name,
    startDate: r.start_date,
    endDate: r.end_date,
    status: r.status,
  })
  const stats = new Map<number, { count: number; last: VenueRegattaRef | null; next: VenueRegattaRef | null }>()
  for (const r of regattas) {
    const s = stats.get(r.venue_id) ?? { count: 0, last: null, next: null }
    if (r.status !== 'scheduled') s.count++
    if (r.status === 'final') s.last = ref(r)
    else s.next ??= ref(r)
    stats.set(r.venue_id, s)
  }
  const topHost = new Map<number, { slug: string; schoolName: string }>()
  for (const h of hosts) if (!topHost.has(h.venue_id)) topHost.set(h.venue_id, { slug: h.slug, schoolName: h.school_name })
  return venues.map((v) => ({
    slug: v.slug,
    name: v.name,
    city: v.city,
    state: v.state,
    latitude: v.latitude,
    longitude: v.longitude,
    regattaCount: stats.get(v.id)?.count ?? 0,
    topHost: topHost.get(v.id) ?? null,
    last: stats.get(v.id)?.last ?? null,
    next: stats.get(v.id)?.next ?? null,
  }))
}

export async function updateVenueLocation(id: number, latitude: number | null, longitude: number | null) {
  await query('UPDATE venues SET latitude = ?, longitude = ? WHERE id = ?', [latitude, longitude, id])
}
