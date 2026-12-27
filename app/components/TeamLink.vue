<script setup lang="ts">
import type { TeamRef } from '~~/shared/types/api'

/**
 * Burgee and school name, linked to the team. `stack` lets the name wrap and puts the suffix
 * (the entry name) on its own line on narrow screens, for tables that must fit a phone. `to` is for
 * another of the team's pages than its first.
 */
withDefaults(
  defineProps<{ team: TeamRef; suffix?: string | null; size?: 'xs' | 'sm' | 'md'; plain?: boolean; stack?: boolean; to?: string }>(),
  { suffix: null, size: 'sm', plain: false, stack: false, to: undefined },
)
</script>

<template>
  <span class="inline-flex min-w-0 items-center gap-1.5 align-middle">
    <TeamBurgee :slug="team.slug" :size="size" />
    <span :class="stack ? 'min-w-0 sm:truncate' : 'truncate'">
      <span v-if="plain">{{ team.schoolName }}</span>
      <NuxtLink v-else :to="to ?? `/teams/${team.slug}`">{{ team.schoolName }}</NuxtLink>
      <span v-if="suffix" class="text-slate-500" :class="stack ? 'block text-xs sm:ml-1 sm:inline sm:text-[length:inherit]' : 'ml-1'">{{
        suffix
      }}</span>
    </span>
  </span>
</template>
