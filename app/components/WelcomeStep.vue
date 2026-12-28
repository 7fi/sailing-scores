<script setup lang="ts">
/** One step of the welcome page: what it's about, and the ways out. `done` once there's nothing left to skip. */
defineProps<{ title: string; done: boolean }>()
defineEmits<{ leave: [] }>()
const route = useRoute()
</script>

<template>
  <div>
    <h1 class="mb-2 text-xl font-bold tracking-tight">{{ title }}</h1>
    <div class="space-y-3 text-[13px] text-slate-700"><slot /></div>
    <div class="mt-4 flex items-center gap-3">
      <button type="button" class="btn max-sm:h-9 max-sm:px-4" :class="{ 'btn-primary': done }" @click="$emit('leave')">{{ done ? 'Done' : 'Skip' }}</button>
      <NuxtLink :to="{ query: { ...route.query, as: undefined } }" class="py-1 text-[13px]">Back</NuxtLink>
    </div>
  </div>
</template>
