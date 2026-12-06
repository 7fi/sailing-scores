import type { HomeWeek } from '../../../shared/types/api'
import { homeWeeks, todayIn } from '../../../shared/utils/weekend'
import { regattasInWeek } from '../../db/queries/regattas'
import { currentSeason } from '../../db/queries/seasons'

/** The home page: this week's regattas (plus anything still in progress) and next week's. */
export default defineEventHandler(async () => {
  const today = todayIn(useRuntimeConfig().timezone)
  const [first, second] = homeWeeks(today)
  const [season, a, b] = await Promise.all([
    currentSeason(),
    regattasInWeek(first.start, first.end, true),
    regattasInWeek(second.start, second.end, false),
  ])
  const shown = new Set(a.map((r) => r.id))
  const weeks: HomeWeek[] = [
    { label: first.label, saturday: first.saturday, sunday: first.sunday, regattas: a },
    { label: second.label, saturday: second.saturday, sunday: second.sunday, regattas: b.filter((r) => !shown.has(r.id)) },
  ]
  return { season: season ? { slug: season.slug, name: season.name } : null, weeks }
})
