import type { HomeWeek } from '../../../shared/types/api'
import { homeWeeks, todayIn, weekContaining, type Week } from '../../../shared/utils/weekend'
import { lastRegattaStartBefore, regattasInWeek, siteTotals } from '../../db/queries/regattas'
import { currentSeason } from '../../db/queries/seasons'

/**
 * The home page: this week's regattas (plus anything still in progress) and next week's.
 * If the first week has none (the off season, or a weekend off), the most recent week that
 * had regattas takes its place, so the page always shows the latest results.
 */
export default defineEventHandler(async () => {
  const today = todayIn(useRuntimeConfig().timezone)
  const [thisWeek, second] = homeWeeks(today)
  let first: Week = thisWeek
  const [season, firstRegattas, b, totals] = await Promise.all([
    currentSeason(),
    regattasInWeek(first.start, first.end, true),
    regattasInWeek(second.start, second.end, false),
    siteTotals(),
  ])
  let a = firstRegattas
  let fallback = false
  if (!a.length) {
    const last = await lastRegattaStartBefore(first.start)
    if (last) {
      first = weekContaining(last, 'Most recent')
      a = await regattasInWeek(first.start, first.end, false)
      fallback = true
    }
  }
  const shown = new Set(a.map((r) => r.id))
  const withYear = fallback && first.sunday.slice(0, 4) !== today.slice(0, 4)
  const weeks: HomeWeek[] = [
    { label: first.label, saturday: first.saturday, sunday: first.sunday, withYear, regattas: a },
    { label: second.label, saturday: second.saturday, sunday: second.sunday, withYear: false, regattas: b.filter((r) => !shown.has(r.id)) },
  ]
  return { season: season ? { slug: season.slug, name: season.name } : null, weeks, totals }
})
