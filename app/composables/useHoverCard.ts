/**
 * A card that floats over the page beside whatever is hovered, for tables that scroll sideways and so
 * can't hold it in a cell. It sits under the hovered element, or above it near the bottom of the
 * screen, and stays open while the pointer moves onto it so its links can be clicked. Touch opens it on
 * tap and closes it on a tap elsewhere; so does Escape. `within` selects everything that opens the card, and
 * the card.
 */
export function useHoverCard<T>(within: string) {
  const card = ref<HTMLElement>()
  const hovered = shallowRef<(T & { el: HTMLElement }) | null>(null)
  const pos = ref<{ top: number; left: number } | null>(null)
  /** Hidden until it's been measured and placed. */
  const cardStyle = computed(() =>
    pos.value ? { top: `${pos.value.top}px`, left: `${pos.value.left}px` } : { top: '0', left: '0', visibility: 'hidden' as const },
  )
  let closeTimer: ReturnType<typeof setTimeout> | undefined

  function openCard(e: Event, what: T) {
    clearTimeout(closeTimer)
    hovered.value = { ...what, el: e.currentTarget as HTMLElement }
    pos.value = null
    nextTick(place)
  }
  function place() {
    const h = hovered.value
    if (!h || !card.value) return
    const { top, left } = placeCard(h.el, card.value)
    pos.value = { top: top + window.scrollY, left: left + window.scrollX }
  }
  function keepCard() {
    clearTimeout(closeTimer)
  }
  function scheduleClose(e: PointerEvent) {
    if (e.pointerType === 'touch') return
    clearTimeout(closeTimer)
    closeTimer = setTimeout(closeCard, 120)
  }
  function closeCard() {
    clearTimeout(closeTimer)
    hovered.value = null
  }
  // For a button in what opens the card: getting to it with the keyboard is like pointing at it.
  let byKeyboard = false
  function focusCard(e: FocusEvent, what: T) {
    byKeyboard = (e.currentTarget as Element).matches(':focus-visible')
    if (byKeyboard) openCard(e, what)
  }
  function blurCard() {
    if (byKeyboard) closeCard()
    byKeyboard = false
  }
  /** A tap outside the card and what opens it closes it. */
  function onDocPointerDown(e: PointerEvent) {
    if (!(e.target as Element | null)?.closest(within)) closeCard()
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') closeCard()
  }
  onMounted(() => {
    document.addEventListener('pointerdown', onDocPointerDown)
    document.addEventListener('keydown', onKeydown)
    window.addEventListener('resize', closeCard)
  })
  onBeforeUnmount(() => {
    clearTimeout(closeTimer)
    document.removeEventListener('pointerdown', onDocPointerDown)
    document.removeEventListener('keydown', onKeydown)
    window.removeEventListener('resize', closeCard)
  })

  return { card, hovered, cardStyle, openCard, keepCard, scheduleClose, closeCard, focusCard, blurCard }
}
