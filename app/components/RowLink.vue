<script setup lang="ts">
/**
 * Makes its parent `.row` clickable as a whole. It's hidden from assistive tech and the tab
 * order because the row's visible primary link already goes to the same place.
 */
defineProps<{ to: string }>()
</script>

<template>
  <NuxtLink :to="to" class="row-link" aria-hidden="true" tabindex="-1" />
</template>
