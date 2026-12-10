import type { VenueDetails } from '../../../shared/types/api'
import { regattasAtVenue } from '../../db/queries/regattas'
import { findVenue } from '../../db/queries/venues'

export default defineEventHandler(async (event) => {
  const row = await findVenue(requireParam(event, 'venue'))
  if (!row) notFound('Venue')
  const venue: VenueDetails = {
    slug: row.slug,
    name: row.name,
    address: row.address,
    city: row.city,
    state: row.state,
    latitude: row.latitude,
    longitude: row.longitude,
    placeId: row.place_id,
  }
  return { venue, regattas: await regattasAtVenue(row.id) }
})
