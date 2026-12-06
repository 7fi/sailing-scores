<script setup lang="ts">
defineProps<{ position: number | null | undefined; of?: number | null }>()
</script>

<template>
  <span v-if="position == null" class="text-slate-400">–</span>
  <span v-else class="tabular-nums whitespace-nowrap">
    <span :class="position === 1 ? 'font-semibold text-slate-900' : 'text-slate-800'">{{ position }}</span>
    <span v-if="of" class="text-slate-400">/{{ of }}</span>
  </span>
</template>
