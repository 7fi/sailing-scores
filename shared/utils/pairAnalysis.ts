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
  /** The share of the fleets this team usually races that they'd be expected to beat now, all of it taken together, and how far off that could be (80%). */
  expected: number
  expectedMargin: number
}

export const pairKey = (skipper: number, crew: number) => `${skipper} ${crew}`

/**
 * L of L·Lᵀ = `a`, in place, for a symmetric positive definite matrix stored by rows. Skips zeros, of which there are
 * many when columns that have nothing to do with each other come first.
 */
function cholesky(a: Float64Array, n: number) {
  for (let k = 0; k < n; k++) {
    const d = Math.sqrt(a[k * n + k]!)
    a[k * n + k] = d
    const below: number[] = []
    for (let i = k + 1; i < n; i++) if (a[i * n + k]) below.push(i)
    for (const i of below) a[i * n + k]! /= d
    for (const i of below) {
      const v = a[i * n + k]!
      for (const j of below) {
        if (j > i) break
        a[i * n + j]! -= v * a[j * n + k]!
      }
    }
  }
}

/** x of L·x = b. */
function forward(l: Float64Array, n: number, b: Float64Array): Float64Array {
  const x = b.slice()
  // Nothing happens before the first row where b isn't zero.
  const first = Math.max(0, b.findIndex((v) => v !== 0))
  for (let i = first; i < n; i++) {
    let v = x[i]!
    for (let k = first; k < i; k++) v -= l[i * n + k]! * x[k]!
    x[i] = v / l[i * n + i]!
  }
  return x
}

/** x of L·Lᵀ·x = b. */
function solve(l: Float64Array, n: number, b: Float64Array): Float64Array {
  const x = forward(l, n, b)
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
  // Pairs first: no result is about two of them, which leaves zeros to skip.
  for (const p of [...outings, ...pairs]) column(`p${pairKey(p.skipper, p.crew)}`, SPREAD.pair)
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

  const known = outings.filter((o) => o.strength != null)
  const usual = known.length ? byRaces(known, (o) => o.strength!) : 0

  const n = columns.size
  const a = new Float64Array(n * n)
  const b = new Float64Array(n)
  for (const { at, spread } of columns.values()) a[at * n + at] = 1 / spread ** 2
  for (const { o, parts } of rows) {
    const weight = 1 / (SPREAD.regatta ** 2 + SPREAD.race ** 2 / o.races)
    const share = o.share - 0.5 + (o.strength == null ? 0 : ((o.strength - usual) / 100) * PER_100_POINTS)
    for (const i of parts) {
      b[i]! += weight * share
      for (const j of parts) a[i * n + j]! += weight
    }
  }
  cholesky(a, n)
  const x = solve(a, n, b)

  /** How far off the sum of some columns could be, 80% of the time. */
  const margin = (parts: number[]) => {
    const picked = new Float64Array(n)
    for (const i of parts) picked[i] = 1
    return EIGHTY * Math.sqrt(sum([...forward(a, n, picked)].map((v) => v * v)))
  }

  const bySkipper = Map.groupBy(outings, (o) => o.skipper)
  const byCrew = Map.groupBy(outings, (o) => o.crew)
  const byPair = Map.groupBy(outings, (o) => pairKey(o.skipper, o.crew))
  return wanted.map(({ p, parts }) => {
    const together = byPair.get(pairKey(p.skipper, p.crew)) ?? []
    const pair = parts.at(-1)!
    const off = margin([pair])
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
      expectedMargin: margin(parts),
    }
  })
}
