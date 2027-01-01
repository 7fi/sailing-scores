<script setup lang="ts">
/** How many there are of something new, in a dot. Red for what's for this user in particular, such as a ping. */
defineProps<{ count: number; urgent?: boolean }>()
</script>

<template>
  <span
    class="inline-flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full px-1 text-[11px] leading-none font-semibold text-white tabular-nums"
    :class="urgent ? 'bg-red-600' : 'bg-brand'"
    aria-hidden="true"
    >{{ count > 99 ? '99+' : count }}</span
  >
</template>
