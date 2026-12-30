<script setup lang="ts">
import { ordinal } from '~~/shared/utils/format'
import { likelyText, likelyWords } from '~~/shared/utils/rankings'

/**
 * Where someone could really stand: a line from the best to the worst place they likely deserve, with both written
 * at its ends, and a dot at the place they have. The dots are in one line down the list, and a longer line always
 * means less sure (see likelyLines). On phones it's only the two numbers.
 */
defineProps<{
  position: number
  best: number
  worst: number
  /** Where the line starts, the dot is and the line ends, in % of the width. */
  line: { from: number; dot: number; to: number }
}>()
</script>

<template>
  <span class="block tabular-nums" :title="`Ranked ${ordinal(position)}, with an 80% chance of belonging somewhere from ${likelyWords({ best, worst })}`">
    <span class="text-xs whitespace-nowrap text-slate-600 sm:sr-only">{{ likelyText({ best, worst }) }}</span>
    <span class="hidden h-5 px-9 text-xs leading-5 text-slate-600 sm:block" aria-hidden="true">
      <span class="relative block h-full">
        <span class="absolute mr-3" :style="{ right: `${100 - line.from}%` }">{{ best }}</span>
        <!-- 7px longer at each end, so that the ends clear the dot even when it's on the first or last place. -->
        <span class="absolute top-1.5 h-2 opacity-55" :style="{ left: `calc(${line.from}% - 7px)`, right: `calc(${100 - line.to}% - 7px)` }">
          <span class="absolute inset-x-0 top-[3px] h-0.5 bg-navy-500" />
          <span class="absolute inset-y-0 left-0 w-0.5 bg-navy-500" />
          <span class="absolute inset-y-0 right-0 w-0.5 bg-navy-500" />
        </span>
        <span class="absolute top-1.5 -ml-1 size-2 rounded-full bg-navy-500" :style="{ left: `${line.dot}%` }" />
        <span class="absolute ml-3" :style="{ left: `${line.to}%` }">{{ worst }}</span>
      </span>
    </span>
  </span>
</template>
