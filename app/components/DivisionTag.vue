<script setup lang="ts">
import { divisionColors } from '~/utils/labels'

defineProps<{ division: string }>()
</script>

<template>
  <span
    class="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-[10px] leading-none font-bold"
    :class="divisionColors[division] ?? 'bg-slate-100'"
    >{{ division }}</span
  >
</template>
