import { regattasAtVenue } from '../../db/queries/regattas'
import { findVenue } from '../../db/queries/venues'

export default defineEventHandler(async (event) => {
  const venue = await findVenue(requireParam(event, 'venue'))
  if (!venue) notFound('Venue')
  const { id, ...rest } = venue
  return { venue: rest, regattas: await regattasAtVenue(id) }
})
