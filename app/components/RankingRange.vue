<script setup lang="ts">
import { ordinal } from '~~/shared/utils/format'
import { likelyText, likelyWords } from '~~/shared/utils/rankings'

/**
 * The best and worst place someone likely deserves, and a bar as long as the number of places between them. Bars
 * start at the same point and share a scale all down the list, so a longer one always means less sure, at the top
 * and at the bottom. On phones it's only the two numbers.
 */
const props = defineProps<{
  position: number
  best: number
  worst: number
  /** The most places between the two for anyone on the list, which fills the width. */
  widest: number
}>()
/** Rounded, so that the server and the browser write the same. */
const length = computed(() => Math.round(((props.worst - props.best) / (props.widest || 1)) * 1000) / 10)
</script>

<template>
  <span class="flex items-center gap-2 tabular-nums" :title="`Ranked ${ordinal(position)}, with an 80% chance of belonging somewhere from ${likelyWords({ best, worst })}`">
    <span class="text-xs leading-5 whitespace-nowrap text-slate-600 sm:w-14 sm:shrink-0">{{ likelyText({ best, worst }) }}</span>
    <span class="hidden h-1.5 flex-1 sm:block" aria-hidden="true"><span class="block h-full min-w-0.5 rounded-r-full bg-navy-500/50" :style="{ width: `${length}%` }" /></span>
  </span>
</template>
