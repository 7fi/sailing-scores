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
