<script setup lang="ts">
import type { UnlinkedRecord } from '~~/shared/types/api'
import { seasonName } from '~~/shared/utils/format'

/** Sailors' records to pick your own from. */
defineProps<{ records: UnlinkedRecord[]; disabled: boolean }>()
defineEmits<{ pick: [record: UnlinkedRecord] }>()

const about = (r: UnlinkedRecord) =>
  [r.team?.schoolName, r.gradYear && `class of ${r.gradYear}`, r.lastSeason ? `last sailed ${seasonName(r.lastSeason)}` : 'no races yet'].filter(Boolean).join(' · ')
</script>

<template>
  <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface">
    <li v-for="r in records" :key="r.slug" class="flex items-center gap-2 px-2 py-1.5">
      <TeamBurgee v-if="r.team" :slug="r.team.slug" size="sm" />
      <span class="min-w-0 flex-1">
        <NuxtLink :to="`/profile/${r.slug}`" target="_blank" class="block truncate font-medium">{{ r.name }}</NuxtLink>
        <span class="block text-xs text-slate-500">{{ about(r) }}</span>
      </span>
      <button type="button" class="btn btn-primary max-sm:h-9" :aria-label="`${r.name} is me`" :disabled="disabled" @click="$emit('pick', r)">This is me</button>
    </li>
  </ul>
</template>
