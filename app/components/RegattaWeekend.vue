<script setup lang="ts">
import type { HubLineupDraft } from '~~/shared/types/lineup'
import { dateRange } from '~~/shared/utils/format'
import { addDays } from '~~/shared/utils/weekend'

/** Back to the season plan from one of its regattas, and across to the others that weekend. For the team's managers. */
defineProps<{ season: string; weekend: HubLineupDraft['weekend'] }>()
const { base } = useHub()
</script>

<template>
  <nav aria-label="Season plan" class="mb-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[13px]">
    <NuxtLink :to="`${base}?view=season&season=${season}#${weekend.saturday}`" class="font-medium">‹ Season plan</NuxtLink>
    <span v-if="weekend.others.length" class="text-slate-600">
      Also {{ dateRange(weekend.saturday, addDays(weekend.saturday, 1)) }}:
      <template v-for="(r, i) in weekend.others" :key="r.eventId">{{ i ? ', ' : '' }}<NuxtLink :to="`${base}/events/${r.eventId}`">{{ r.title }}</NuxtLink> <span class="whitespace-nowrap tabular-nums">({{ r.filled }} of {{ r.seats }})</span></template>
    </span>
  </nav>
</template>
