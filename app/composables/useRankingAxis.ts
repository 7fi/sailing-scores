import { bySeason } from '~~/shared/utils/rankings'

/**
 * The bottom axis of a chart with a step for each ranking. They're evenly spaced, whatever the days between
 * them, so summers don't take up room. Gives where each day goes, and where each season starts, named where
 * there's room before the next. `days` are oldest first.
 */
export function useRankingAxis(days: Ref<string[]>, width: Ref<number>, margin: { left: number; right: number }) {
  const plotWidth = computed(() => Math.max(40, width.value - margin.left - margin.right))
  /** How far apart two rankings are. */
  const step = computed(() => (days.value.length > 1 ? plotWidth.value / (days.value.length - 1) : plotWidth.value))
  /** Rounded, since the server and the browser can differ in the last digit. */
  const x = (i: number) => Math.round((margin.left + (days.value.length > 1 ? i * step.value : plotWidth.value)) * 10) / 10

  const seasons = computed(() => {
    let i = 0
    const starts = bySeason(days.value).map((s) => {
      const start = { label: s.season.toUpperCase(), i }
      i += s.days.length
      return start
    })
    let free = 0
    return starts.map((s) => {
      const named = x(s.i) >= free && x(s.i) + 26 <= width.value
      if (named) free = x(s.i) + 28
      return { ...s, named }
    })
  })
  return { plotWidth, step, x, seasons }
}
