<script setup lang="ts">
import type { RankingRecord } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { likelyText, listHeading, rankingPath, ratingText } from '~~/shared/utils/rankings'

/** Where a team or sailor stands on one ranking, and how that has changed. The slot goes under the first line. */
const props = defineProps<{ record: RankingRecord; days: string[] }>()
const last = computed(() => props.record.history.at(-1))
</script>

<template>
  <section>
    <SectionHeading>
      <NuxtLink :to="rankingPath(record.list)">{{ listHeading(record.list) }}</NuxtLink>
    </SectionHeading>
    <div class="rounded border border-slate-200 bg-surface py-1">
      <p v-if="record.now" class="flex flex-wrap items-baseline gap-x-2 px-2 text-[13px] text-slate-600 tabular-nums">
        <span
          ><span class="text-base font-semibold text-slate-900">{{ ordinal(record.now.position) }}</span> of {{ record.of }}</span
        >
        <RankChange v-if="days.length > 1" :position="record.now.position" :previous="record.previous" :back="record.back" />
        <span>Likely {{ likelyText(record.now) }}</span>
        <span>Rating {{ ratingText(record.now.rating, record.list) }} ±{{ Math.round(record.now.margin) }}</span>
      </p>
      <p v-else-if="last" class="px-2 text-[13px] text-slate-600">
        Not ranked now. Last ranked {{ ordinal(last.position) }}, {{ dateRange(last.day, last.day, true) }}.
      </p>
      <slot />
      <RankingHistory v-if="record.history.length > 1" class="mt-0.5" :list="record.list" :days="days" :history="record.history" />
    </div>
  </section>
</template>
