/** Changing the order boats finished in. Places are one per boat, by index, and null for a boat without one. */
export type Places = (number | null)[]

export const lastPlace = (places: Places) => Math.max(0, ...places.map((p) => p ?? 0))

/**
 * Give boat `i` a place that may be someone else's. Boats in the way make room: they move toward the place it had,
 * or down if it had none, and only as far as the first free one.
 */
export function moveFinish(places: Places, i: number, to: number): Places {
  const from = places[i]
  const step = from != null && from < to ? -1 : 1
  const out: Places = places.map((p, j) => (j === i ? null : p))
  let end = to
  while (out.includes(end)) end += step
  const inTheWay = (p: number) => (step === 1 ? p >= to && p < end : p <= to && p > end)
  return out.map((p, j) => (j === i ? to : p != null && inTheWay(p) ? p + step : p))
}

/** Take away boat `i`'s place. Everyone behind it moves up one. */
export function takeOutFinish(places: Places, i: number): Places {
  const from = places[i]
  return places.map((p, j) => (j === i ? null : from != null && p != null && p > from ? p - 1 : p))
}
