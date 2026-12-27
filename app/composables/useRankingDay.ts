/**
 * Which past rankings to show, kept in the URL (`?day=`). The latest have no `?day=`, so that a link to
 * them keeps showing the latest.
 */
export function useRankingDay() {
  const route = useRoute()
  const asked = computed(() => (typeof route.query.day === 'string' ? route.query.day : undefined))
  /** The same page on another day, instead of the season a team's page may be on. `days` are all there are, oldest first. */
  const linkTo = (day: string, days: string[]) => ({ query: { ...route.query, season: undefined, day: day === days.at(-1) ? undefined : day } })
  const go = (day: string, days: string[]) => navigateTo(linkTo(day, days), { replace: true })
  return { asked, linkTo, go }
}
