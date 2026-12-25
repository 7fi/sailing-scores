<script setup lang="ts">
import type { ProfileRef } from '~~/shared/types/api'

/** People (sailors and accounts) as a list of profile links, each with their team. */
defineProps<{ people: ProfileRef[]; empty: string }>()
</script>

<template>
  <ul v-if="people.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
    <li v-for="p in people" :key="p.slug" class="row flex items-center gap-2 px-2 py-1">
      <RowLink :to="`/profile/${p.slug}`" />
      <NuxtLink :to="`/profile/${p.slug}`" class="min-w-0 truncate font-medium">{{ p.name }}</NuxtLink>
      <span v-if="p.team" class="ml-auto inline-flex min-w-0 items-center gap-1 text-xs text-slate-500">
        <TeamBurgee :slug="p.team.slug" size="xs" />
        <span class="truncate">{{ p.team.schoolName }}</span>
      </span>
    </li>
  </ul>
  <p v-else class="text-[13px] text-slate-500">{{ empty }}</p>
</template>
