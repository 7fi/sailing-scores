<script setup lang="ts">
/** How many places someone went up or down since the rankings before. `back`: they were in earlier ones, but not those. */
const props = defineProps<{ position: number; previous: number | null; back: boolean }>()
const change = computed(() => {
  if (props.previous == null) return { shown: props.back ? 'back' : 'new', class: 'text-slate-500' }
  const up = props.previous - props.position
  if (up > 0) return { shown: `▲${up}`, read: `Up ${up}`, class: 'text-emerald-800' }
  if (up < 0) return { shown: `▼${-up}`, read: `Down ${-up}`, class: 'text-red-700' }
  return { shown: '–', read: 'No change', class: 'text-slate-400' }
})
</script>

<template>
  <span class="text-xs whitespace-nowrap tabular-nums" :class="change.class">
    <span :aria-hidden="change.read ? 'true' : undefined">{{ change.shown }}</span>
    <span v-if="change.read" class="sr-only">{{ change.read }}</span>
  </span>
</template>
