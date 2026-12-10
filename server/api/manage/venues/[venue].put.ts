import { venueLocationInput } from '../../../../shared/validation/schemas'
import { findVenue, updateVenueLocation } from '../../../db/queries/venues'

/** Site admins correct where a venue is (its map pin and the weather shown for it). */
export default defineEventHandler(async (event) => {
  await requireAdmin(event)
  const venue = await findVenue(requireParam(event, 'venue'))
  if (!venue) notFound('Venue')
  const { latitude, longitude } = await readInput(event, venueLocationInput)
  // Five decimal places (about a metre), as the column stores them.
  const round = (x: number | null) => (x == null ? null : Math.round(x * 1e5) / 1e5)
  await updateVenueLocation(venue.id, round(latitude), round(longitude))
  return { latitude: round(latitude), longitude: round(longitude) }
})
