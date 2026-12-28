<script setup lang="ts">
/**
 * A share from 0 to 100% as a dot, with the part where the true number probably is shaded: long when there are few
 * races to go by. `average` puts a thin mark at the number for all of someone's races. Hollow with only a few races.
 */
defineProps<{ share: number; low: number; high: number; average?: number; few?: boolean; title?: string }>()
/** Rounded, so that the server and the browser write the same. */
const at = (share: number) => `${Math.round(share * 1000) / 10}%`
</script>

<template>
  <span class="relative block h-4 rounded bg-slate-100 px-1.5" :title="title ?? `${percent(share)}, likely between ${percent(low)} and ${percent(high)}`">
    <span class="relative block h-full">
      <span class="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-navy-500/35" :style="{ left: at(low), width: at(high - low) }" />
      <span v-if="average != null" class="absolute inset-y-0 w-px bg-slate-400" :style="{ left: at(average) }" />
      <span
        class="absolute top-1/2 size-2 -translate-1/2 rounded-full border-2 border-navy-500"
        :class="few ? 'bg-surface' : 'bg-navy-500'"
        :style="{ left: at(share) }"
      />
    </span>
  </span>
</template>
