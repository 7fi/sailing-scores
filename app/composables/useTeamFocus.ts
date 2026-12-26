/** The team a list of races is narrowed to, kept in the URL (?team=<entry id>) so it can be shared. */
export function useTeamFocus(teams: MaybeRefOrGetter<{ entryId: number }[]>) {
  const route = useRoute()
  const focus = computed(() => {
    const id = Number(route.query.team)
    return toValue(teams).some((t) => t.entryId === id) ? id : null
  })
  /** The same for a select, where no team is ''. */
  const focused = computed<number | ''>({
    get: () => focus.value ?? '',
    set: (id) => navigateTo({ query: { ...route.query, team: id || undefined } }, { replace: true }),
  })
  return { focus, focused }
}
