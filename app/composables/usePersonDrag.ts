import type { HubPerson } from '~~/shared/types/hub'

/** How long to hold a finger on someone before they lift. A shorter touch that moves is a scroll. */
const HOLD_MS = 250
/** Dragging this close to the top or bottom of the window scrolls it. */
const EDGE = 56

/**
 * Move people between places by dragging, or by clicking someone and then a place (which also works
 * from the keyboard). A place is any element with `data-place`; its value goes to `onDrop`.
 *
 * Built on pointer events because the browser's own drag and drop doesn't work with touch on every
 * phone. The element around the people and places, `root`, needs `@touchmove="blockScroll"`. Places outside it are
 * someone else's and don't count: a practice can have pairs and cars on one page.
 */
export function usePersonDrag(root: Readonly<Ref<HTMLElement | null>>, onDrop: (person: HubPerson, place: string) => void) {
  /** Whoever is being dragged, or was clicked and is waiting for a place. */
  const held = shallowRef<HubPerson | null>(null)
  const dragging = ref(false)
  const over = ref<string | null>(null)
  const at = reactive({ x: 0, y: 0 })

  const placeAt = () => {
    const place = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('[data-place]')
    return place && root.value?.contains(place) ? place.dataset.place! : null
  }

  let pressed: { person: HubPerson; x: number; y: number; touch: boolean } | null = null
  let hold: ReturnType<typeof setTimeout> | undefined
  let frame = 0
  /** Letting go of a drag also counts as a click on whatever is there. */
  let ignoreClick = false

  function lift() {
    if (!pressed) return
    held.value = pressed.person
    dragging.value = true
    frame = requestAnimationFrame(follow)
  }
  /** While dragging: which place is under the pointer, scrolling near the edges to reach the others. */
  function follow() {
    if (at.y < EDGE) window.scrollBy(0, -8)
    else if (at.y > window.innerHeight - EDGE) window.scrollBy(0, 8)
    over.value = placeAt()
    frame = requestAnimationFrame(follow)
  }
  function release() {
    clearTimeout(hold)
    cancelAnimationFrame(frame)
    pressed = null
    dragging.value = false
    over.value = null
    window.removeEventListener('pointermove', moved)
    window.removeEventListener('pointerup', dropped)
    window.removeEventListener('pointercancel', cancel)
  }
  function cancel() {
    release()
    held.value = null
  }

  function moved(e: PointerEvent) {
    if (!pressed) return
    at.x = e.clientX
    at.y = e.clientY
    if (dragging.value) return
    const distance = Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y)
    if (pressed.touch) {
      if (distance > 8) release()
    } else if (distance > 4) lift()
  }
  function dropped() {
    if (!dragging.value) return release()
    const person = held.value
    const place = placeAt()
    ignoreClick = true
    setTimeout(() => (ignoreClick = false), 100)
    cancel()
    if (person && place) onDrop(person, place)
  }

  /** @pointerdown on a person. */
  function press(e: PointerEvent, person: HubPerson) {
    if (e.button !== 0) return
    release()
    pressed = { person, x: e.clientX, y: e.clientY, touch: e.pointerType === 'touch' }
    at.x = e.clientX
    at.y = e.clientY
    if (pressed.touch) hold = setTimeout(lift, HOLD_MS)
    window.addEventListener('pointermove', moved)
    window.addEventListener('pointerup', dropped)
    window.addEventListener('pointercancel', cancel)
  }
  /** @click on a person: pick them, or put them back. */
  function pick(person: HubPerson) {
    if (!ignoreClick) held.value = held.value?.key === person.key ? null : person
  }
  /** @click on a place: whoever was picked goes there. False if nobody was. */
  function place(where: string): boolean {
    const person = held.value
    if (ignoreClick || !person) return ignoreClick
    held.value = null
    onDrop(person, where)
    return true
  }
  /** @touchmove around it all: a finger that is dragging someone mustn't scroll the page. */
  function blockScroll(e: TouchEvent) {
    if (dragging.value && e.cancelable) e.preventDefault()
  }

  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancel()
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKey)
    cancel()
  })
  return { held, dragging, over, at, press, pick, place, cancel, blockScroll }
}
