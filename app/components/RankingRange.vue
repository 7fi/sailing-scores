<script setup lang="ts">
/**
 * A rating as a dot, on a bar covering where the true one likely is (80% sure). `from` and `to` are the
 * ends of the scale, the same for every row of a table, so that bars which overlap are hard to tell apart
 * for certain. The numbers are in the row, so this is only for looking at.
 */
const props = defineProps<{ rating: number; margin: number; from: number; to: number }>()
const at = (rating: number) => `${((rating - props.from) / (props.to - props.from || 1)) * 100}%`
</script>

<template>
  <span class="relative block h-3 w-full" aria-hidden="true">
    <span class="absolute inset-x-0 top-1/2 h-px bg-slate-100" />
    <span
      class="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-navy-500/35"
      :style="{ left: at(rating - margin), width: `${((2 * margin) / (to - from || 1)) * 100}%` }"
    />
    <span class="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-navy-500" :style="{ left: at(rating) }" />
  </span>
</template>
