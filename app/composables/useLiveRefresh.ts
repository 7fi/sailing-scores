/** Re-fetch every `seconds` while `active` is true and the tab is visible. */
export function useLiveRefresh(refresh: () => Promise<unknown>, active: MaybeRefOrGetter<boolean>, seconds = 60) {
  let timer: ReturnType<typeof setInterval> | undefined
  const stop = () => {
    if (timer) clearInterval(timer)
    timer = undefined
  }
  onMounted(() => {
    watch(
      () => toValue(active),
      (on) => {
        stop()
        if (on) {
          timer = setInterval(() => {
            if (document.visibilityState === 'visible') refresh()
          }, seconds * 1000)
        }
      },
      { immediate: true },
    )
  })
  onBeforeUnmount(stop)
}

/**
 * useFetch options for a page that refreshes itself. When a request fails Nuxt empties `data`, and the page with
 * it; with these, what was there stays until a later one works.
 */
export function keepWhatsThere(key: () => string) {
  const nuxtApp = useNuxtApp()
  // The payload has the last answer. Typed as nothing, which is what it is before the first.
  return { key, default: () => nuxtApp.payload.data[key()] as undefined }
}
