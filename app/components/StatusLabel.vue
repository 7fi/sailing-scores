<script setup lang="ts">
defineProps<{ status: string }>()
const labels: Record<string, string> = { scheduled: 'Upcoming', in_progress: 'In progress', final: 'Final' }
</script>

<template>
  <span :class="status === 'in_progress' ? 'font-medium text-slate-900' : 'text-slate-500'">{{ labels[status] ?? status }}</span>
</template>
