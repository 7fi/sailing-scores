<script setup lang="ts">
import type { ChampionshipHow } from '~~/shared/types/api'

/** How someone got into a championship, linked to the regattas that decided it. */
defineProps<{ how: ChampionshipHow[] }>()
</script>

<template>
  <span>
    <template v-for="(h, i) in how" :key="i"
      ><template v-if="i">, </template
      ><NuxtLink v-if="h.regatta" :to="`/${h.regatta.season}/${h.regatta.slug}`" :title="h.regatta.name">{{ h.text }}</NuxtLink
      ><template v-else>{{ h.text }}</template></template
    >
  </span>
</template>
