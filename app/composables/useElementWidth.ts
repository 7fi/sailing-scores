/**
 * The width of an element, kept up to date. Starts at `initial` so server and client render
 * the same first frame; the real width arrives once the element is mounted.
 */
export function useElementWidth(el: Ref<HTMLElement | undefined>, initial = 640) {
  const width = ref(initial)
  let observer: ResizeObserver | undefined
  onMounted(() => {
    observer = new ResizeObserver(([e]) => (width.value = Math.round(e!.contentRect.width)))
    if (el.value) observer.observe(el.value)
  })
  onBeforeUnmount(() => observer?.disconnect())
  return width
}
