import type { Progression } from '~~/shared/scoring/progression'
import type { Division } from '~~/shared/scoring/types'

/** The whole regatta, or one division on its own. */
export type ProgressView = 'all' | Division

const round1 = (x: number) => Math.round(x * 10) / 10

/**
 * Running totals after each step of a view. Steps are the view's races in sailing order;
 * the view's team penalties are added on its last step, so the end matches the standings.
 */
export function runningTotals(p: Progression, view: ProgressView) {
  const index = p.steps.map((s, i) => ({ ...s, i })).filter((s) => view === 'all' || s.division === view)
  const totals = new Map<number, number[]>()
  for (const e of p.entries) {
    let sum = 0
    const run = index.map((s) => (sum = round1(sum + (e.points[s.i] ?? 0))))
    const penalty = Object.entries(e.penalties)
      .filter(([d]) => view === 'all' || d === view)
      .reduce((s, [, pts]) => s + pts, 0)
    if (run.length && penalty) run[run.length - 1] = round1(run.at(-1)! + penalty)
    totals.set(e.entryId, run)
  }
  return { steps: index, totals }
}

/** "1A" in the whole regatta, "1" within one division. */
export const stepLabel = (s: { number: number; division: Division }, view: ProgressView) =>
  view === 'all' ? `${s.number}${s.division}` : String(s.number)

/**
 * A color per team, by finishing place. Hues step round the wheel by the golden angle and
 * lightness alternates, so teams that finish next to each other never look alike. Twenty
 * teams can't all be told apart by color alone: the labels and hover carry identity.
 * Dark mode lifts the lightness (--team-lift in main.css).
 */
export function teamColor(index: number): string {
  const hue = (index * 137.508 + 250) % 360
  const light = [0.56, 0.7, 0.48][index % 3]
  return `oklch(calc(${light} + var(--team-lift)) 0.13 ${hue.toFixed(1)})`
}
