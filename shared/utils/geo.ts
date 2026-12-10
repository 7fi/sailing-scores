/** Radius for "nearby" venues and regattas around a place. */
export const NEARBY_KM = 25

/** Great-circle distance in km. */
export function distanceKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180
  const dLat = (bLat - aLat) * rad
  const dLon = (bLon - aLon) * rad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** A latitude/longitude box containing every point within `km` of the center, for an indexed prefilter. */
export function boundingBox(lat: number, lon: number, km: number) {
  const dLat = km / 111.32
  const dLon = km / (111.32 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01))
  return { minLat: lat - dLat, maxLat: lat + dLat, minLon: lon - dLon, maxLon: lon + dLon }
}
