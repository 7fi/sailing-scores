<script setup lang="ts">
import { signed } from '~~/shared/utils/rankings'

/** Points a rating went up or down: "+36" or "−12". */
const props = defineProps<{ points: number }>()
const color = computed(() => (Math.round(props.points) > 0 ? 'text-emerald-800' : Math.round(props.points) < 0 ? 'text-red-700' : 'text-slate-500'))
</script>

<template>
  <span class="whitespace-nowrap tabular-nums" :class="color">{{ signed(points) }}</span>
</template>
