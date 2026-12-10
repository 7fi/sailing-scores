<script setup lang="ts">
defineProps<{ errors: string[] }>()
</script>

<template>
  <ul v-if="errors.length" class="space-y-px text-[13px] text-red-700" role="alert">
    <li v-for="e in errors" :key="e">{{ e }}</li>
  </ul>
</template>
