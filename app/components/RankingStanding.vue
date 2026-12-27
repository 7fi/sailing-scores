<script setup lang="ts">
import type { RankingRecord } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { likelyWords, listHeading, rankingPath, ratingText } from '~~/shared/utils/rankings'

/**
 * Where a team or sailor stands on one ranking, and how that has changed. With a `day` it's as of then, and
 * a click on the chart picks another. The slot goes under the first line.
 */
const props = defineProps<{ record: RankingRecord; days: string[]; day?: string }>()
defineEmits<{ pick: [day: string] }>()
/** The last ranking they were in, before the day shown. */
const last = computed(() => props.record.history.findLast((h) => !props.day || h.day < props.day))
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
        <RankChange v-if="(day ?? days.at(-1)) !== days[0]" :position="record.now.position" :previous="record.previous" :back="record.back" />
        <span>Likely {{ likelyWords(record.now) }}</span>
        <!-- On its own line in narrow columns, so that charts next to each other line up. -->
        <span class="xl:basis-full">Rating {{ ratingText(record.now.rating, record.list) }} ±{{ Math.round(record.now.margin) }}</span>
      </p>
      <p v-else class="px-2 text-[13px] text-slate-600">
        Not ranked {{ day && day !== days.at(-1) ? 'then' : 'now' }}.
        <template v-if="last">Last ranked {{ ordinal(last.position) }}, {{ dateRange(last.day, last.day, true) }}.</template>
      </p>
      <slot />
      <RankingHistory
        v-if="record.history.length > 1"
        class="mt-0.5"
        :list="record.list"
        :days="days"
        :history="record.history"
        :day="day"
        @pick="$emit('pick', $event)"
      />
    </div>
  </section>
</template>
