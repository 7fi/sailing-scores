<script setup lang="ts">
/** Someone on the team, with a link to their profile when they have one. */
defineProps<{ person: { name: string; slug: string | null } }>()
</script>

<template>
  <NuxtLink v-if="person.slug" :to="`/profile/${person.slug}`">{{ person.name }}</NuxtLink>
  <span v-else>{{ person.name }}</span>
</template>
