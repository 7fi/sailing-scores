import type { Division, FinishCode } from './types'

/**
 * Every counted race in sailing order (1A, 1B, 2A, 2B, …) with what each entry scored in it,
 * for the regatta page's charts. Running totals, ranks and division views are left to the
 * charts. Team penalties have no race, so they come separately, per division.
 */
export interface Progression {
  steps: { number: number; division: Division }[]
  entries: {
    entryId: number
    /** Points in each step; null when no finish is recorded. */
    points: (number | null)[]
    codes: (FinishCode | null)[]
    penalties: Partial<Record<Division, number>>
  }[]
}

export function raceProgression(input: {
  entryIds: number[]
  divisions: Division[]
  races: { id: number; division: Division; number: number; counted: boolean }[]
  finishes: { raceId: number; entryId: number; points: number | null; code: FinishCode | null }[]
  penalties: { entryId: number; division: Division; points: number }[]
}): Progression {
  const order = (d: Division) => input.divisions.indexOf(d)
  const counted = input.races
    .filter((r) => r.counted && order(r.division) >= 0)
    .sort((a, b) => a.number - b.number || order(a.division) - order(b.division))
  const stepOf = new Map(counted.map((r, i) => [r.id, i]))

  const entries = new Map(
    input.entryIds.map((entryId) => [
      entryId,
      {
        entryId,
        points: counted.map(() => null as number | null),
        codes: counted.map(() => null as FinishCode | null),
        penalties: {} as Partial<Record<Division, number>>,
      },
    ]),
  )
  for (const f of input.finishes) {
    const step = stepOf.get(f.raceId)
    const entry = entries.get(f.entryId)
    if (step == null || !entry) continue
    entry.points[step] = f.points
    entry.codes[step] = f.code
  }
  for (const p of input.penalties) {
    const entry = entries.get(p.entryId)
    if (entry) entry.penalties[p.division] = (entry.penalties[p.division] ?? 0) + p.points
  }
  return { steps: counted.map((r) => ({ number: r.number, division: r.division })), entries: [...entries.values()] }
}

/**
 * The middle half of a set of finishes: drop the best and worst quarter, and these are the
 * ends of what's left. Both ends are real finishes, never an average of two.
 */
export function middleHalf(points: number[]): [number, number] | null {
  if (!points.length) return null
  const sorted = [...points].sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.ceil(q * sorted.length) - 1]!
  return [at(0.25), at(0.75)]
}
