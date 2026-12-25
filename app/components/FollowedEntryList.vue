<script setup lang="ts">
import type { FollowedEntry } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'

/**
 * Regattas of the sailors you follow, one line each: who, where and the team's place.
 * `noteUnposted` marks the ones whose team hasn't said who sails, in a list that mixes both.
 */
withDefaults(defineProps<{ entries: FollowedEntry[]; noteUnposted?: boolean }>(), { noteUnposted: false })

/** Names shown before "and 3 more". */
const SHOWN = 3
const to = (e: FollowedEntry) => `/${e.regatta.season}/${e.regatta.slug}`
</script>

<template>
  <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
    <li v-for="e in entries" :key="`${e.regatta.id}/${e.team.slug}/${e.sailors[0]?.slug}`" class="row flex items-center gap-2 px-2 py-1">
      <RowLink :to="to(e)" />
      <TeamBurgee :slug="e.team.slug" size="xs" :label="e.team.schoolName" />
      <span class="min-w-0 flex-1">
        <span class="block">
          <template v-for="(s, i) in e.sailors.slice(0, SHOWN)" :key="s.slug"
            >{{ i ? ', ' : '' }}<NuxtLink :to="`/profile/${s.slug}`" class="font-medium">{{ s.name }}</NuxtLink></template
          ><template v-if="e.sailors.length > SHOWN"> and {{ e.sailors.length - SHOWN }} more</template>
        </span>
        <span class="block truncate text-xs text-slate-500">
          <span v-if="e.when === 'Racing now'" class="font-medium text-navy-700">Racing now · </span>
          <NuxtLink :to="to(e)">{{ e.regatta.name }}</NuxtLink>
          · {{ dateRange(e.regatta.startDate, e.regatta.endDate, !e.when) }}
        </span>
        <span v-if="noteUnposted && !e.posted" class="block text-xs text-slate-500">Team entered, sailors not posted yet</span>
      </span>
      <Placement v-if="e.position != null || e.regatta.status !== 'scheduled'" :position="e.position" :of="e.regatta.entryCount" />
    </li>
  </ul>
</template>
