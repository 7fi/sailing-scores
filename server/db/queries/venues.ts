import { queryOne } from '../../utils/db'
import type { VenueRow } from '../types'

export function findVenue(slug: string) {
  return queryOne<VenueRow>('SELECT id, slug, name, address, city, state FROM venues WHERE slug = ?', [slug])
}
