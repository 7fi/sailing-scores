/** Moving people between the skipper/crew pairs of a practice. The page and the server both use it, so a drop shows at once. */
import type { PAIR_SEATS } from '../validation/constants'

export type PairSeat = (typeof PAIR_SEATS)[number]
export interface Pair<P> {
  /** Tells the practice's pairs apart. Stays the same while others come and go, so there can be gaps. */
  id: number
  skipper: P | null
  crew: P | null
}
/** A seat in a pair, or in a new one (null). */
export interface PairPlace {
  pair: number | null
  seat: PairSeat
}

/**
 * Put someone in a seat, or take them out of their pair (null). Whoever was in the seat gets the
 * one this person came from, or none if they weren't in a pair. Pairs left empty go away.
 */
export function movePerson<P extends { key: string }>(pairs: Pair<P>[], person: P, to: PairPlace | null): Pair<P>[] {
  const next = pairs.map((p) => ({ ...p }))
  let from: { pair: Pair<P>; seat: PairSeat } | undefined
  for (const pair of next) {
    for (const seat of ['skipper', 'crew'] as const) {
      if (pair[seat]?.key !== person.key) continue
      from = { pair, seat }
      pair[seat] = null
    }
  }
  if (to) {
    let target = next.find((p) => p.id === to.pair)
    if (!target) next.push((target = { id: Math.max(0, ...next.map((p) => p.id)) + 1, skipper: null, crew: null }))
    const before = target[to.seat]
    target[to.seat] = person
    if (from && before) from.pair[from.seat] = before
  }
  return next.filter((p) => p.skipper || p.crew)
}
