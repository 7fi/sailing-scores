<script setup lang="ts">
/**
 * The card of usePopCard, shown with v-if while it's open. A native popover, so a table that scrolls sideways
 * doesn't cut it off, though it's in the page right after its button, where the Tab key expects it.
 */
const props = defineProps<{ anchor: HTMLElement | undefined }>()

const el = ref<HTMLElement>()
defineExpose({ el })
/** Hidden until it's been measured and placed. */
const style = ref<Record<string, string>>({ top: '0', left: '0', visibility: 'hidden' })

onMounted(() => {
  if (!props.anchor || !el.value) return
  el.value.showPopover?.()
  const { top, left } = placeCard(props.anchor, el.value)
  style.value = { top: `${top}px`, left: `${left}px` }
})
</script>

<template>
  <span
    ref="el"
    popover="manual"
    class="fixed inset-auto z-50 m-0 max-h-[70vh] w-max max-w-[min(18rem,calc(100vw-16px))] overflow-y-auto rounded border border-slate-200 bg-surface px-2.5 py-1.5 text-left text-[13px] leading-5 font-normal tracking-normal whitespace-pre-line text-slate-700 normal-case shadow-lg"
    :style="style"
  >
    <slot />
  </span>
</template>
