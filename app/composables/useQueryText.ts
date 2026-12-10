/**
 * A text box kept in the URL (`?{name}=`), so reloading or sharing the page shows the same
 * thing. Returns the input's model, which updates at once, and the URL value, which follows
 * after a short pause in typing (the page reads that one).
 */
export function useQueryText(name: string, delay = 250) {
  const route = useRoute()
  const value = computed(() => (typeof route.query[name] === 'string' ? (route.query[name] as string) : ''))
  const input = ref(value.value)
  let timer: ReturnType<typeof setTimeout> | undefined
  watch(input, (v) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (v.trim() === value.value) return
      navigateTo({ query: { ...route.query, [name]: v.trim() || undefined } }, { replace: true })
    }, delay)
  })
  // Back, forward, or a link changed the URL: show its value.
  watch(value, (v) => {
    if (v !== input.value.trim()) input.value = v
  })
  onBeforeUnmount(() => clearTimeout(timer))
  return { input, value }
}
