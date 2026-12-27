<script setup lang="ts">
import { ordinal } from '~~/shared/utils/format'
import { likelyText, likelyWords } from '~~/shared/utils/rankings'

/**
 * Where someone could really stand: a bar from the best to the worst place they likely deserve, with both
 * written at its ends, and a dot at the place they have. Every row of a table shares a scale, on which
 * 100th to 50th is as big a step as 10th to 5th. On phones it's only the two numbers.
 */
const props = defineProps<{
  position: number
  best: number
  worst: number
  /** The first and last place on the scale. */
  first: number
  last: number
}>()
/** Rounded, since the server and the browser can differ in the last digit of a logarithm. */
const at = (place: number) => Math.round((Math.log(place / props.first) / Math.log(props.last / props.first || 2)) * 1000) / 10
</script>

<template>
  <span class="block tabular-nums" :title="`Ranked ${ordinal(position)}, with an 80% chance of belonging somewhere from ${likelyWords({ best, worst })}`">
    <span class="text-xs whitespace-nowrap text-slate-600 sm:sr-only">{{ likelyText({ best, worst }) }}</span>
    <span class="relative hidden h-5 px-7 text-xs leading-5 text-slate-600 sm:block" aria-hidden="true">
      <span class="relative block h-full">
        <span v-if="best < worst" class="absolute mr-2" :style="{ right: `${100 - at(best)}%` }">{{ best }}</span>
        <span class="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-navy-500/35" :style="{ left: `${at(best)}%`, width: `${at(worst) - at(best)}%` }" />
        <span class="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-navy-500" :style="{ left: `${at(position)}%` }" />
        <span class="absolute ml-2" :style="{ left: `${at(worst)}%` }">{{ worst }}</span>
      </span>
    </span>
  </span>
</template>
