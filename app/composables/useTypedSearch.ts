/**
 * Matches for what someone is typing, from the server: asked for after a short pause, and only the latest answer
 * counts. For lists too long to load whole.
 */
export function useTypedSearch<T>(find: (text: string) => Promise<T[]>, delay = 200) {
  const found = ref<T[]>([]) as Ref<T[]>
  let timer: ReturnType<typeof setTimeout> | undefined
  let latest = 0
  function search(text: string) {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const mine = ++latest
      const matches = text.trim() ? await find(text).catch(() => []) : []
      if (mine === latest) found.value = matches
    }, delay)
  }
  onBeforeUnmount(() => clearTimeout(timer))
  return { found, search }
}
