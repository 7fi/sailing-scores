/**
 * How well expected finishes do: predicts past regattas as the site would have on the Tuesday before each, from only what was
 * known then, and compares that with how they finished.
 *
 *   npm run expected-finish:check                 regattas since fall 2024, which the weights weren't fitted to
 *   npm run expected-finish:check -- --weeks 4    the same from four weeks earlier
 *   npm run expected-finish:check -- --fit        work out the weights in model.ts again, from fall 2016 to spring 2024
 *
 * It only reads the database. The one thing it can't know is who was on the schedule: it takes the teams that sailed.
 */
import 'dotenv/config'
import type { RegattaSummary, RegattaType } from '../../shared/types/api'
import { addDays } from '../../shared/utils/weekend'
import { dbConfigFromEnv, describeDb } from '../db/config'
import { knownBefore } from '../db/queries/expectedFinish'
import { getPool, query } from '../utils/db'
import { canExpect, chancesOf, expectedPlaces, isForecast, likelyRatings, type Expected, type Ratings } from './model'

const args = process.argv.slice(2)
const fit = args.includes('--fit')
const weeks = Number(args[args.indexOf('--weeks') + 1] ?? 0) || 0
const [from, to] = fit ? ['2016-08-01', '2024-08-01'] : ['2024-08-01', '2100-01-01']
/** Regattas looked up at a time. */
const AT_ONCE = 6

// What Nuxt gives the site's own code.
Object.assign(globalThis, { useRuntimeConfig: () => ({ db: dbConfigFromEnv() }) })

const LEVELS: [name: string, types: RegattaType[]][] = [
  ['Nationals, semifinals and ACCs', ['championship', 'showcase']],
  ['Conference championships', ['conference_championship']],
  ['Cross-regional', ['cross_regional', 'intersectional']],
  ['Regional', ['regional', 'two_conference']],
  ['Smaller', []],
]
const levelOf = (r: Past) => LEVELS.find(([, types]) => types.includes(r.type)) ?? LEVELS.at(-1)!

type Past = Pick<RegattaSummary, 'id' | 'name' | 'type' | 'scoring' | 'divisionCount' | 'singlehanded' | 'participant' | 'startDate' | 'endDate' | 'hidden'>
interface Result {
  regatta: Past
  /** Best finisher first. */
  boats: { ratings: Ratings; expected: Expected; alone: number }[]
}

const tuesdayBefore = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 4) % 7 || 7))

async function pastRegattas(): Promise<Past[]> {
  const rows = await query<Omit<Past, 'singlehanded' | 'hidden'>>(
    `SELECT id, name, type, scoring, division_count AS divisionCount, participant, start_date AS startDate, end_date AS endDate
       FROM regattas
      WHERE status = 'final' AND hidden_at IS NULL AND singlehanded = 0 AND start_date >= ? AND start_date < ? AND start_date NOT BETWEEN '2020-08-01' AND '2021-07-31'
      ORDER BY start_date, id`,
    [from, to],
  )
  return rows.map((r) => ({ ...r, singlehanded: false, hidden: false })).filter(isForecast)
}

async function predict(regatta: Past): Promise<Result | null> {
  const [known, finish] = await Promise.all([
    knownBefore(regatta, addDays(tuesdayBefore(regatta.startDate), -7 * weeks)),
    query<{ entry_id: number; position: number }>('SELECT entry_id, position FROM entry_results WHERE regatta_id = ? AND position IS NOT NULL ORDER BY position, entry_id', [regatta.id]),
  ])
  if (!known || !canExpect(known) || !finish.length) return null
  const ratings = likelyRatings(known)
  const expected = expectedPlaces(chancesOf(ratings, regatta.type))
  const list = known.teamRacing ? known.teamRatings : known.fleetRatings
  const at = new Map(known.field.boats.map((b, i) => [b.entry!.id, { ratings: ratings[i]!, expected: expected[i]!, alone: list.get(b.teamId) ?? 0 }]))
  return { regatta, boats: finish.flatMap((f) => at.get(f.entry_id) ?? []) }
}

/** How many pairs of boats finished in the order that `of` says, with ties half right. */
function pairs(results: Result[], of: (b: Result['boats'][number]) => number) {
  let [right, all] = [0, 0]
  for (const { boats } of results)
    for (let i = 0; i < boats.length; i++)
      for (let j = i + 1; j < boats.length; j++) {
        const lead = of(boats[i]!) - of(boats[j]!)
        right += lead > 0 ? 1 : lead === 0 ? 0.5 : 0
        all++
      }
  return right / all
}
const percent = (share: number, digits = 0) => `${(100 * share).toFixed(digits)}%`

function show(results: Result[]) {
  const row = (name: string, some: Result[]) => {
    const boats = some.flatMap((r) => r.boats.map((b, i) => ({ ...b.expected, finish: i + 1 })))
    return {
      '': name,
      Regattas: some.length,
      Boats: (boats.length / some.length).toFixed(1),
      'Pairs right': percent(pairs(some, (b) => -b.expected.place), 1),
      'By the ranking alone': percent(pairs(some, (b) => b.alone), 1),
      'Places off': (boats.reduce((n, b) => n + Math.abs(b.place - b.finish), 0) / boats.length).toFixed(1),
      'Winner in top 3': percent(some.filter((r) => r.boats[0]!.expected.place <= 3).length / some.length),
      'In range': percent(boats.filter((b) => b.finish >= b.best && b.finish <= b.worst).length / boats.length),
    }
  }
  const table = (of: Result[]) => LEVELS.flatMap((level) => {
    const some = of.filter((r) => levelOf(r.regatta) === level)
    return some.length ? [row(level[0], some)] : []
  }).concat(row('All', of))
  for (const [name, some] of [['Fleet racing', results.filter((r) => r.regatta.scoring !== 'team')], ['Team racing', results.filter((r) => r.regatta.scoring === 'team')]] as const) {
    console.log(`\n${name}`)
    console.table(table(some))
  }
  const boats = results.flatMap((r) => r.boats.map((b, i) => ({ said: b.expected.topThree, was: i < 3 })))
  console.log('\nThe chance of a top three, and how often it came true')
  console.table([0, 0.1, 0.25, 0.4, 0.55, 0.7, 0.85].map((low, i, all) => {
    const some = boats.filter((b) => b.said >= low && b.said < (all[i + 1] ?? 1.01))
    return { Boats: some.length, Said: percent(some.reduce((n, b) => n + b.said, 0) / some.length), Was: percent(some.filter((b) => b.was).length / some.length) }
  }))
}

/** The weights that make the finishing orders likeliest (Plackett-Luce), by Newton's method. */
function weightsOf(regattas: number[][][]): number[] {
  const n = regattas[0]![0]!.length
  let w = new Array<number>(n).fill(0)
  for (let round = 0; round < 30; round++) {
    const slope = new Array<number>(n).fill(0)
    const curve = slope.map(() => new Array<number>(n).fill(0))
    for (const boats of regattas) {
      // From the last boat up, so that each step has everyone not yet finished.
      const [sums, squares] = [new Array<number>(n).fill(0), curve.map(() => new Array<number>(n).fill(0))]
      let total = 0
      for (const x of [...boats].reverse()) {
        const e = Math.exp(x.reduce((s, v, i) => s + v * w[i]!, 0))
        total += e
        for (let i = 0; i < n; i++) {
          sums[i]! += e * x[i]!
          for (let j = 0; j < n; j++) squares[i]![j]! += e * x[i]! * x[j]!
        }
        for (let i = 0; i < n; i++) {
          slope[i]! += x[i]! - sums[i]! / total
          for (let j = 0; j < n; j++) curve[i]![j]! += squares[i]![j]! / total - (sums[i]! / total) * (sums[j]! / total)
        }
      }
    }
    const step = n === 1 ? [slope[0]! / curve[0]![0]!] : solveTwo(curve, slope)
    w = w.map((v, i) => v + step[i]!)
    if (Math.max(...step.map(Math.abs)) < 1e-6) break
  }
  return w
}
/** The two numbers that `m` turns into `v`. */
function solveTwo(m: number[][], v: number[]): number[] {
  const [a, b, c, d] = m.flat() as [number, number, number, number]
  const [x, y] = v as [number, number]
  const det = a * d - b * c
  return [(d * x - b * y) / det, (a * y - c * x) / det]
}

function showWeights(results: Result[]) {
  const big = new Set(LEVELS.slice(0, 3))
  for (const [name, some] of [['big', results.filter((r) => big.has(levelOf(r.regatta)))], ['small', results.filter((r) => !big.has(levelOf(r.regatta)))]] as const) {
    // In hundreds of points around the average there, so the powers stay small.
    const inputs = (team: boolean) => some.filter((r) => (r.regatta.scoring === 'team') === team).map((r) => {
      const x = r.boats.map((b) => ('teamRacing' in b.ratings ? [b.ratings.teamRacing] : [b.ratings.left, b.ratings.sent]))
      return x.map((row) => row.map((v, i) => (v - x.reduce((s, o) => s + o[i]!, 0) / x.length) / 100))
    })
    const [[left, sent], [teamRacing]] = [weightsOf(inputs(false)), weightsOf(inputs(true))]
    console.log(`${name}: { left: ${left!.toFixed(3)}, sent: ${sent!.toFixed(3)}, teamRacing: ${teamRacing!.toFixed(3)} }`)
  }
}

async function main() {
  console.log(`Database: ${describeDb(dbConfigFromEnv())}`)
  const regattas = await pastRegattas()
  const results: Result[] = []
  let next = 0
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let r = regattas[next++]; r; r = regattas[next++]) {
      const result = await predict(r)
      if (result) results.push(result)
    }
  }))
  console.log(`${results.length} of ${regattas.length} regattas from ${from} had enough teams rated${weeks ? `, ${weeks} weeks before the last Tuesday` : ''}`)
  if (fit) showWeights(results)
  else show(results)
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => getPool().end())
