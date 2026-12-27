<script setup lang="ts">
import { RACES_TO_BE_RANKED, type RankingList } from '~~/shared/utils/rankings'
import { dateRange } from '~~/shared/utils/format'
import { useRanking } from '~/services/rankings'

const TITLES: Record<string, string> = { teams: 'Team', skippers: 'Skipper', crews: 'Crew', pairs: 'Pair', 'team-racing': 'Team racing' }
definePageMeta({ validate: (route) => ['', 'skippers', 'crews', 'pairs', 'team-racing'].includes(String(route.params.list ?? '')) })

const route = useRoute()
const tab = computed(() => String(route.params.list || 'teams'))
/** Teams and team racing have a women's ranking too (?women=1). */
const hasWomen = computed(() => tab.value === 'teams' || tab.value === 'team-racing')
const women = computed(() => route.query.women === '1')
const list = computed<RankingList>(() => {
  if (tab.value === 'teams') return women.value ? 'women' : 'open'
  if (tab.value === 'team-racing') return women.value ? 'women-team-racing' : 'open-team-racing'
  return tab.value as RankingList
})
const { data } = await useRanking(list, () => (typeof route.query.day === 'string' ? route.query.day : undefined))
useSeoMeta({ title: () => `${TITLES[tab.value]} rankings` })

/** Who's on the list and what their rating is, in a sentence or two. */
const enough = `who have raced this school year, with ${RACES_TO_BE_RANKED} or more races`
const about: Record<RankingList, string> = {
  open: 'How strong each team is with its best two skippers and two crews of this school year.',
  women: "How strong each team is with its best two women skippers and two crews of this school year, for teams that sail women's regattas.",
  skippers: `Skippers ${enough} in the last 12 months.`,
  crews: `Crews ${enough} in the last 12 months. Ratings are points above or below the average ranked crew.`,
  pairs: `Skippers and crews ${enough} together in the last 12 months.`,
  'open-team-racing': 'Teams with 10 or more team races in the last 12 months. Ratings start from fleet racing strength and move with team racing results.',
  'women-team-racing': "Teams with 10 or more women's team races in the last 12 months. Ratings start from fleet racing strength and move with team racing results.",
}

// ---------------------------------------------------------------- filters, all in the URL
const { input: filter, value: term } = useQueryText('q')
const conference = computed({
  get: () => (typeof route.query.conference === 'string' ? route.query.conference : ''),
  set: (c) => navigateTo({ query: { ...route.query, conference: c || undefined } }, { replace: true }),
})
/** The ones on this list, and the one picked on another list even if nobody from it is on this one. */
const conferences = computed(() =>
  [...new Set([...(data.value?.rows ?? []).flatMap((r) => r.conference ?? []), conference.value])].filter(Boolean).sort(),
)
const matching = computed(() => {
  const t = term.value.trim().toLowerCase()
  return (data.value?.rows ?? []).filter(
    (r) =>
      (!conference.value || r.conference === conference.value) &&
      (!t || [r.team.schoolName, ...r.sailors.map((s) => s.name)].some((name) => name.toLowerCase().includes(t))),
  )
})

/** Long lists start with the top 100. `?all=1` shows the rest, and so does sorting, which could put anyone first. */
const TOP = 100
const shown = computed(() => (route.query.all === '1' || route.query.sort ? matching.value : matching.value.slice(0, TOP)))
</script>

<template>
  <div v-if="data">
    <RankingsHeader :day="data.day" :days="data.days" />
    <p v-if="!data.day" class="text-[13px] text-slate-500">There are no rankings yet.</p>
    <template v-else>
      <div class="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <nav v-if="hasWomen" class="inline-flex overflow-hidden rounded border border-slate-300 text-[13px]" aria-label="Open or women's">
          <NuxtLink
            v-for="k in [{ label: 'Open', women: undefined }, { label: 'Women\'s', women: '1' }]"
            :key="k.label"
            :to="{ query: { ...route.query, women: k.women } }"
            replace
            class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline"
            :class="!!k.women === women ? 'bg-brand !text-white' : 'bg-surface text-slate-700 hover:bg-slate-50'"
            :aria-current="!!k.women === women ? 'true' : undefined"
            >{{ k.label }}</NuxtLink
          >
        </nav>
        <select v-model="conference" class="input" aria-label="Conference">
          <option value="">All conferences</option>
          <option v-for="c in conferences" :key="c" :value="c">{{ c }}</option>
        </select>
        <label class="min-w-40 flex-1 sm:max-w-56">
          <span class="sr-only">Filter</span>
          <input v-model="filter" type="search" :placeholder="hasWomen ? 'Filter teams…' : 'Filter sailors or teams…'" class="input w-full" />
        </label>
      </div>
      <p class="mb-1.5 text-[13px] text-slate-600">
        {{ about[list] }}
        <template v-if="list !== 'crews'">100 points ahead means winning about 64% of the time.</template>
        <template v-if="data.previousDay"> Change is since {{ dateRange(data.previousDay, data.previousDay) }}.</template>
      </p>
      <RankingTable :list="list" :rows="shown" :previous-day="data.previousDay" />
      <p v-if="matching.length > shown.length" class="mt-1.5 text-[13px] text-slate-600">
        The top {{ TOP }} of {{ matching.length }}.
        <NuxtLink :to="{ query: { ...route.query, all: '1' } }" replace>Show all</NuxtLink>
      </p>
    </template>
  </div>
</template>
