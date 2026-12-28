<script setup lang="ts">
/**
 * A word or a mark with more to say. Pointing at it with a mouse, a tap or the keyboard opens the `text` on a card,
 * where a `title` would need a mouse. `mark` is for a sign such as * or a code, which needs no line under it.
 * `cover` makes the whole of the nearest positioned element open it. `cut` ends a long word with dots.
 */
defineProps<{ text: string; mark?: boolean; cover?: boolean; cut?: boolean }>()

const { anchor, card, open, show, hide, inside } = usePopCard()

/** Whether a click opened it, or kept it open: then it stays when the mouse leaves. */
let kept = false
let timer: ReturnType<typeof setTimeout> | undefined
function enter(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  clearTimeout(timer)
  if (!open.value) kept = false
  show()
}
function leave(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || kept) return
  clearTimeout(timer)
  // Long enough to reach the card, to read or select what's on it.
  timer = setTimeout(hide, 120)
}
function click() {
  clearTimeout(timer)
  if (open.value && kept) return hide()
  kept = true
  show()
}
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <span data-hint @pointerleave="leave" @focusout="(e) => !inside(e.relatedTarget) && hide()">
    <button
      ref="anchor"
      type="button"
      class="cursor-help [text-transform:inherit] before:absolute before:content-['']"
      :class="[
        cover ? '!static before:inset-0 before:z-10' : mark ? 'relative before:-inset-y-1.5 before:-right-2.5 before:-left-2' : 'relative before:-inset-x-1.5 before:-inset-y-1',
        (cover || cut) && 'max-w-full truncate align-bottom',
        !mark && !cover && !cut && 'underline decoration-slate-400 decoration-dotted underline-offset-2',
      ]"
      :aria-expanded="open"
      @pointerenter="enter"
      @click="click"
    >
      <slot /><span class="sr-only">: {{ text }}</span>
    </button>
    <PopCard v-if="open" ref="card" :anchor="anchor" aria-hidden="true" @pointerenter="enter">{{ text }}</PopCard>
  </span>
</template>
