<script setup lang="ts">
/** A sail number, with a swatch of the sail's color where the host or the scorer gave one. */
defineProps<{ sail: string | null | undefined; color?: string | null }>()
</script>

<template>
  <span v-if="sail" class="whitespace-nowrap">
    <span v-if="color" class="mr-1 inline-block size-[0.6em] rounded-xs border border-slate-400/50 align-baseline" :style="{ background: color }" aria-hidden="true" />{{ sail }}
  </span>
  <span v-else class="text-slate-400">–</span>
</template>
