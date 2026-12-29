<script setup lang="ts">
import type { SailorStats } from '~~/shared/types/api'
import { STAT_DIMENSIONS } from '~~/shared/utils/sailorStats'
import { recordText } from '~~/shared/utils/teamRacing'

/**
 * For someone who has done several kinds of racing: what they add up to, and a big tab for each kind. Everything
 * under it is about the one picked, because places mean nothing in team racing and records nothing in the others.
 */
const props = defineProps<{ stats: SailorStats }>()
const route = useRoute()

/** Changing the kind of racing keeps the season and drops the rest, which may mean nothing there. */
const others = Object.fromEntries(STAT_DIMENSIONS.filter((d) => d !== 'season').map((d) => [d, undefined]))
const tabs = computed(() =>
  props.stats.kinds.map(({ kind, total }, i) => ({
    kind,
    total,
    to: { query: { ...route.query, ...others, racing: i ? kind : undefined } },
    picked: kind === props.stats.kind,
  })),
)
const career = computed(() => props.stats.career)
const several = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
</script>

<template>
  <section class="mb-3">
    <p class="mb-1.5 text-[13px] text-slate-600">
      <span class="font-semibold text-slate-900">{{ racesText(career.races) }}</span> in all, at {{ regattasText(career.regattas) }}{{ career.venues ? ` and ${several(career.venues, 'venue')}` : '' }} over
      {{ several(career.seasons, 'season') }}
    </p>
    <nav class="grid grid-cols-2 gap-2" :class="tabs.length > 2 ? 'sm:grid-cols-3' : 'max-w-2xl'" aria-label="Kind of racing">
      <NuxtLink
        v-for="t in tabs"
        :key="t.kind"
        :to="t.to"
        replace
        class="rounded border px-2.5 py-1.5 hover:no-underline sm:px-3 sm:py-2"
        :class="t.picked ? 'border-navy-700 bg-navy-50 ring-1 ring-navy-700' : 'border-slate-300 bg-surface hover:border-navy-500 hover:bg-slate-50'"
        :aria-current="t.picked ? 'true' : undefined"
      >
        <span class="flex items-baseline justify-between gap-x-2">
          <span class="font-semibold text-slate-900 sm:text-base">{{ racingKinds[t.kind] }}</span>
          <span v-if="t.picked" class="text-xs text-slate-600 max-sm:hidden">Showing</span>
          <span v-else class="text-xs font-medium text-navy-700"><span class="max-sm:hidden">Show this</span><span class="sm:hidden">Show</span></span>
        </span>
        <span class="block text-[13px] text-slate-600 tabular-nums">
          {{ racesText(t.total.races) }}<span class="max-sm:hidden"> · </span><br class="sm:hidden" />{{ t.total.record ? `${recordText(t.total.record)} record` : `average place ${t.total.place!.toFixed(1)}` }}
        </span>
      </NuxtLink>
    </nav>
  </section>
</template>
