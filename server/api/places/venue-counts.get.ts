import { venueCounts } from '../../db/queries/places'

/** ?at=lat,lon;lat,lon → how many venues are within 25 km of each point, in order. */
export default defineEventHandler(async (event) => {
  const at = getQuery(event).at
  const points = (typeof at === 'string' ? at.split(';') : []).slice(0, 20).map((pair) => {
    const [lat, lon] = pair.split(',').map(Number)
    return { lat: lat!, lon: lon! }
  })
  if (!points.length || points.some((p) => !(Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180))) {
    fail(400, 'Give points as at=lat,lon;lat,lon.')
  }
  return venueCounts(points)
})
