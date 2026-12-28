/** Who races whom: round robins for team racing, and the order they're sailed in. */

export type Pairing = [team1: number, team2: number]

/**
 * A round robin of every team in `teams` by the circle method, as rounds of races in which nobody is in two.
 * Each team is team 1 as often as team 2, or once more or less when it has an odd number of races.
 */
export function roundRobin(teams: number[]): Pairing[][] {
  const odd = teams.length % 2 === 1
  // With an even number, one team sits in the middle and the rest go round it. With an odd one, a bye does.
  const circle = odd ? teams : teams.slice(1)
  const middle = odd ? null : teams[0]!
  const n = circle.length
  if (n < 1 || (odd && n < 3)) return []
  return Array.from({ length: n }, (_, turn) => {
    const races: Pairing[] = []
    if (middle != null) races.push(turn % 2 ? [circle[turn]!, middle] : [middle, circle[turn]!])
    for (let i = 1; i <= (n - 1) / 2; i++) {
      const [ahead, behind] = [(turn + i) % n, (turn - i + n) % n]
      // Going round the circle the shorter way, whoever comes first is team 1. That's half of everyone's races.
      races.push((behind - ahead + n) % n <= (n - 1) / 2 ? [circle[ahead]!, circle[behind]!] : [circle[behind]!, circle[ahead]!])
    }
    return races
  })
}

/**
 * Put races in flights of `size` that can be on the water together, since nobody is in two of them. Of the races
 * that fit, the next one is whichever has teams that have waited longest, so teams get a break where they can.
 */
export function inFlights(races: Pairing[], size: number): Pairing[][] {
  const left = [...races]
  const lastFlight = new Map<number, number>()
  const flights: Pairing[][] = []
  while (left.length) {
    const flight: Pairing[] = []
    const busy = new Set<number>()
    while (flight.length < size) {
      let best = -1
      let rested = Infinity
      left.forEach(([a, b], i) => {
        if (busy.has(a) || busy.has(b)) return
        const sailed = Math.max(lastFlight.get(a) ?? -1, lastFlight.get(b) ?? -1)
        if (sailed < rested) [best, rested] = [i, sailed]
      })
      if (best < 0) break
      const [race] = left.splice(best, 1)
      flight.push(race!)
      for (const team of race!) {
        busy.add(team)
        lastFlight.set(team, flights.length)
      }
    }
    flights.push(flight)
  }
  return flights
}

/** Swap the sides of any race between teams that have met before, so each is team 1 in turn. `before` is in sailing order. */
export function alternateSides(races: Pairing[], before: Pairing[]): Pairing[] {
  const key = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`)
  const last = new Map(before.map(([a, b]) => [key(a, b), a]))
  return races.map(([a, b]) => (last.get(key(a, b)) === a ? [b, a] : [a, b]))
}
