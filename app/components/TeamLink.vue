<script setup lang="ts">
import type { TeamRef } from '~~/shared/types/api'

withDefaults(defineProps<{ team: TeamRef; suffix?: string | null; size?: 'xs' | 'sm' | 'md'; plain?: boolean }>(), {
  suffix: null,
  size: 'sm',
  plain: false,
})
</script>

<template>
  <span class="inline-flex min-w-0 items-center gap-1.5 align-middle">
    <TeamBurgee :slug="team.slug" :size="size" />
    <span class="truncate">
      <span v-if="plain">{{ team.schoolName }}</span>
      <NuxtLink v-else :to="`/teams/${team.slug}`">{{ team.schoolName }}</NuxtLink>
      <span v-if="suffix" class="ml-1 text-slate-500">{{ suffix }}</span>
    </span>
  </span>
</template>
