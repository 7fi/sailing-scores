/** Closes the card that's open, so there's only ever one. */
let closeOpen: (() => void) | undefined

/**
 * A small card beside a button: put `anchor` on the button and `card` on a <PopCard> next to it. Escape, a tap
 * elsewhere, scrolling and leaving the page close it.
 */
export function usePopCard() {
  const anchor = ref<HTMLElement>()
  const card = ref<{ el: HTMLElement | undefined }>()
  const open = ref(false)
  let width = 0

  function show() {
    if (open.value) return
    closeOpen?.()
    closeOpen = hide
    open.value = true
    width = window.innerWidth
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeydown)
    window.addEventListener('scroll', onScroll, { capture: true, passive: true })
    window.addEventListener('resize', onResize)
  }
  function hide() {
    if (!open.value) return
    open.value = false
    if (closeOpen === hide) closeOpen = undefined
    document.removeEventListener('pointerdown', onPointerDown)
    document.removeEventListener('keydown', onKeydown)
    window.removeEventListener('scroll', onScroll, { capture: true })
    window.removeEventListener('resize', onResize)
  }

  const inside = (target: EventTarget | null) =>
    target instanceof Node && (!!anchor.value?.contains(target) || !!card.value?.el?.contains(target))
  const onPointerDown = (e: PointerEvent) => !inside(e.target) && hide()
  const onKeydown = (e: KeyboardEvent) => e.key === 'Escape' && hide()
  const onScroll = (e: Event) => !card.value?.el?.contains(e.target as Node) && hide()
  // A phone's address bar coming and going changes the height only.
  const onResize = () => window.innerWidth !== width && hide()
  onBeforeUnmount(hide)

  return { anchor, card, open: readonly(open), show, hide, inside }
}
