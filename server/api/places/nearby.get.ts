import { z } from 'zod'
import { placeNearby } from '../../db/queries/places'

/** Venues within 25 km of ?lat=&lon=, with their regattas, host teams and most frequent sailors. */
export default defineEventHandler(async (event) => {
  const parsed = z
    .object({ lat: z.coerce.number().min(-90).max(90), lon: z.coerce.number().min(-180).max(180) })
    .safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Give lat and lon.')
  return placeNearby(parsed.data.lat, parsed.data.lon)
})
