<script setup lang="ts">
import type { EntrySailor, TeamRef } from '~~/shared/types/api'

/**
 * One of a regatta's entries: the school and the name of its boat ("Bears 2"), or at a singlehanded regatta
 * who it is and their school. `stack` puts the second part on its own line on narrow screens. `plain` has no links.
 */
defineProps<{
  team: TeamRef
  name: string
  sailor?: EntrySailor | null
  size?: 'xs' | 'sm'
  plain?: boolean
  stack?: boolean
}>()
</script>

<template>
  <span v-if="sailor" class="inline-flex min-w-0 items-center gap-1.5 align-middle">
    <TeamBurgee :slug="team.slug" :size="size ?? 'sm'" />
    <span :class="stack ? 'min-w-0 sm:truncate' : 'truncate'">
      <span v-if="plain">{{ sailor.name }}</span>
      <NuxtLink v-else :to="`/profile/${sailor.slug}`">{{ sailor.name }}</NuxtLink>
      <span class="text-slate-500" :class="stack ? 'block text-xs sm:ml-1 sm:inline sm:text-[length:inherit]' : 'ml-1'">{{ team.schoolName }}</span>
    </span>
  </span>
  <TeamLink v-else :team="team" :suffix="name" :size="size ?? 'sm'" :plain="plain" :stack="stack" />
</template>
