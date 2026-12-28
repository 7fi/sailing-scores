/**
 * Whether two people sail better together than each does with others.
 *
 * Comparing averages would mislead: a coach sends the best pairs to the hardest regattas, people improve from
 * year to year, and a few good races can be luck. So every result is taken to be a sum: the team's average, the
 * skipper, the crew, each one's form that school year, how strong the fleet was, luck at the regatta, and what's
 * particular to the two of them together. How much each part varies was measured on college sailing's results
 * since fall 2021 (28,160 boats at regattas, 107 teams; restricted maximum likelihood). The parts that fit a team's
 * results best then follow from solving one set of equations. With few races together the last part stays near zero,
 * because luck explains the results well enough. (In statistics: a mixed model with best linear unbiased predictions.)
 *
 * What was measured also says how much to expect. Skippers differ a lot (0.13), crews less (0.03), and pairs hardly:
 * 0.02, or 2 boats in 100. So most pairs come out as no different, and that's the honest answer.
 */

/** Standard deviations, as shares of the fleet beaten. */
export const SPREAD = { skipper: 0.128, skipperYear: 0.039, crew: 0.034, crewYear: 0.014, pair: 0.021, regatta: 0.118, race: 0.216 } as const
/** How much less of a fleet is beaten for every 100 points that its teams are rated higher. */
export const PER_100_POINTS = 0.097
/** The fleet "average" stands for, in team ratings: about the middle of all regattas. */
export const AVERAGE_FLEET = 1700
const EIGHTY = 1.2816

/** A skipper and crew in one boat at one regatta. */
export interface PairOuting {
  skipper: number
  crew: number
  regattaId: number
  /** The fall of the school year: 2026 for fall 2026 and spring 2027. */
  year: number
  races: number
  /** The average share of the other boats that they beat in those races. */
  share: number
  /** Their average place, and boats in the race. */
  place: number
  fleet: number
  /** The average rating of the teams there; null if it isn't known. */
  strength: number | null
}

export interface WithOthers {
  races: number
  share: number
}

export interface PairResult {
  skipper: number
  crew: number
  races: number
  regattas: number
  /** Null without races together. */
  share: number | null
  place: number | null
  fleet: number | null
  /** What the skipper did with other crews, and the crew with other skippers. Null if they never have. */
  skipperOthers: WithOthers | null
  crewOthers: WithOthers | null
  /** How much more of the fleet they beat together than their results with others say, and where that's 80% sure to be. */
  effect: number
  low: number
  high: number
  /** The share of an average fleet they'd be expected to beat now, all of it taken together. */
  expected: number
}

export const pairKey = (skipper: number, crew: number) => `${skipper} ${crew}`

/** L of L·Lᵀ = `a`, in place, for a symmetric positive definite matrix stored by rows. */
function cholesky(a: Float64Array, n: number) {
  for (let j = 0; j < n; j++) {
    for (let i = j; i < n; i++) {
      let v = a[i * n + j]!
      for (let k = 0; k < j; k++) v -= a[i * n + k]! * a[j * n + k]!
      a[i * n + j] = i === j ? Math.sqrt(v) : v / a[j * n + j]!
    }
  }
}

/** Solves L·Lᵀ·x = b, starting at the first row where b isn't zero. */
function solve(l: Float64Array, n: number, b: Float64Array, first = 0): Float64Array {
  const x = b.slice()
  for (let i = first; i < n; i++) {
    let v = x[i]!
    for (let k = first; k < i; k++) v -= l[i * n + k]! * x[k]!
    x[i] = v / l[i * n + i]!
  }
  for (let i = n - 1; i >= 0; i--) {
    let v = x[i]!
    for (let k = i + 1; k < n; k++) v -= l[k * n + i]! * x[k]!
    x[i] = v / l[i * n + i]!
  }
  return x
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0)
/** Averaged over races, so that a regatta with twice as many counts twice. */
function byRaces(outings: PairOuting[], of: (o: PairOuting) => number): number {
  return sum(outings.map((o) => of(o) * o.races)) / sum(outings.map((o) => o.races))
}
const others = (outings: PairOuting[]): WithOthers | null => (outings.length ? { races: sum(outings.map((o) => o.races)), share: byRaces(outings, (o) => o.share) } : null)

/**
 * Everything about these pairs, from all the outings any of them were part of. `pairs` can have some who have never
 * raced together, such as two who've only practiced. `year` is the school year `expected` is for.
 */
export function analyzePairs(outings: PairOuting[], pairs: { skipper: number; crew: number }[], year: number): PairResult[] {
  // Each part of the sum is a column. The average is one too, and could be anything.
  const columns = new Map<string, { at: number; spread: number }>()
  const column = (key: string, spread: number) => {
    const have = columns.get(key)
    if (have) return have.at
    columns.set(key, { at: columns.size, spread })
    return columns.size - 1
  }
  const partsOf = (o: Pick<PairOuting, 'skipper' | 'crew' | 'year'>) => [
    column('average', 1),
    column(`s${o.skipper}`, SPREAD.skipper),
    column(`s${o.skipper} ${o.year}`, SPREAD.skipperYear),
    column(`c${o.crew}`, SPREAD.crew),
    column(`c${o.crew} ${o.year}`, SPREAD.crewYear),
    column(`p${pairKey(o.skipper, o.crew)}`, SPREAD.pair),
  ]
  const rows = outings.map((o) => ({ o, parts: partsOf(o) }))
  const wanted = pairs.map((p) => ({ p, parts: partsOf({ ...p, year }) }))

  const n = columns.size
  const a = new Float64Array(n * n)
  const b = new Float64Array(n)
  for (const { at, spread } of columns.values()) a[at * n + at] = 1 / spread ** 2
  for (const { o, parts } of rows) {
    const weight = 1 / (SPREAD.regatta ** 2 + SPREAD.race ** 2 / o.races)
    const share = o.share - 0.5 + (o.strength == null ? 0 : ((o.strength - AVERAGE_FLEET) / 100) * PER_100_POINTS)
    for (const i of parts) {
      b[i]! += weight * share
      for (const j of parts) a[i * n + j]! += weight
    }
  }
  cholesky(a, n)
  const x = solve(a, n, b)

  const bySkipper = Map.groupBy(outings, (o) => o.skipper)
  const byCrew = Map.groupBy(outings, (o) => o.crew)
  const byPair = Map.groupBy(outings, (o) => pairKey(o.skipper, o.crew))
  return wanted.map(({ p, parts }) => {
    const together = byPair.get(pairKey(p.skipper, p.crew)) ?? []
    const pair = parts.at(-1)!
    const unit = new Float64Array(n)
    unit[pair] = 1
    const off = EIGHTY * Math.sqrt(solve(a, n, unit, pair)[pair]!)
    const effect = x[pair]!
    return {
      ...p,
      races: sum(together.map((o) => o.races)),
      regattas: new Set(together.map((o) => o.regattaId)).size,
      share: together.length ? byRaces(together, (o) => o.share) : null,
      place: together.length ? byRaces(together, (o) => o.place) : null,
      fleet: together.length ? byRaces(together, (o) => o.fleet) : null,
      skipperOthers: others((bySkipper.get(p.skipper) ?? []).filter((o) => o.crew !== p.crew)),
      crewOthers: others((byCrew.get(p.crew) ?? []).filter((o) => o.skipper !== p.skipper)),
      effect,
      low: effect - off,
      high: effect + off,
      expected: Math.min(1, Math.max(0, 0.5 + sum(parts.map((i) => x[i]!)))),
    }
  })
}
