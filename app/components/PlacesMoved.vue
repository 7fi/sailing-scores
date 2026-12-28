<script setup lang="ts">
/** How many places a team has moved since the reader last looked. Always as wide, so a table doesn't change when one does. */
defineProps<{ position: number | null; moved: number | undefined }>()
</script>

<template>
  <span class="inline-block w-6 text-left"><RankChange v-if="moved && position != null" class="!text-[10px]" :position="position" :previous="position + moved" :back="false" /></span>
</template>
