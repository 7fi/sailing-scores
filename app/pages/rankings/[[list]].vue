<script setup lang="ts">
import type { RankingRow } from '~~/shared/types/api'
import { likelyWords, RACES_TO_BE_RANKED, type RankingList } from '~~/shared/utils/rankings'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { useRanking } from '~/services/rankings'

const TITLES: Record<string, string> = { teams: 'Team', skippers: 'Skipper', crews: 'Crew', pairs: 'Pair' }
definePageMeta({ validate: (route) => ['', 'skippers', 'crews', 'pairs'].includes(String(route.params.list ?? '')) })

const route = useRoute()
const tab = computed(() => String(route.params.list || 'teams'))
/** Every ranking has a women's one (?women=1). Teams have fleet racing and team racing (?racing=team). */
const women = computed(() => route.query.women === '1')
const teamRacing = computed(() => tab.value === 'teams' && route.query.racing === 'team')
const list = computed<RankingList>(() => {
  if (teamRacing.value) return women.value ? 'women-team-racing' : 'open-team-racing'
  if (tab.value === 'teams') return women.value ? 'women' : 'open'
  return `${women.value ? 'women-' : ''}${tab.value}` as RankingList
})
const { asked } = useRankingDay()
const { data } = await useRanking(list, asked)
useSeoMeta({ title: () => `${women.value ? "Women's " : ''}${TITLES[tab.value]}${teamRacing.value ? ' racing' : ''} rankings` })

/** Who's on the list and what their rating is, in a sentence or two. */
const races = `${RACES_TO_BE_RANKED} or more`
const about: Record<RankingList, string> = {
  open: 'How strong each team is with its best two skippers and two crews of this school year.',
  women: "How strong each team is with its best two women skippers and two crews of this school year, for teams that sail women's regattas.",
  'open-team-racing': 'Teams with 10 or more team races in the last 12 months. Ratings start from fleet racing strength and move with team racing results.',
  'women-team-racing': "Teams with 10 or more women's team races in the last 12 months. Ratings start from fleet racing strength and move with team racing results.",
  skippers: `Skippers who have raced this school year, with ${races} fleet races in the last 12 months.`,
  'women-skippers': `Women with ${races} races as skipper in women's regattas in the last 12 months. All of their fleet racing counts, so ratings are the same as on the open list.`,
  crews: `Crews who have raced this school year, with ${races} fleet races in the last 12 months. Ratings are points above or below the average ranked crew.`,
  'women-crews': `Women with ${races} races as crew in women's regattas in the last 12 months. All of their fleet racing counts, so ratings are the same as on the open list: points above or below the average ranked crew.`,
  pairs: `Skippers and crews with ${races} fleet races together in the last 12 months.`,
  'women-pairs': `Women with ${races} races together in women's regattas in the last 12 months. All of their fleet racing counts, so ratings are the same as on the open list.`,
}
/** Someone near the top who could belong higher or lower, to explain the bars with. */
const example = computed(() => data.value?.rows.find((r) => r.best < r.position && r.position < r.worst))
const nameOf = (r: RankingRow) => r.sailors.map((s) => s.name).join(' and ') || r.team.schoolName

// ---------------------------------------------------------------- filters, all in the URL
const racingChoices = computed(() => [
  { label: 'Fleet racing', query: { racing: undefined }, picked: !teamRacing.value },
  { label: 'Team racing', query: { racing: 'team' }, picked: teamRacing.value },
])
const womenChoices = computed(() => [
  { label: 'Open', query: { women: undefined }, picked: !women.value },
  { label: "Women's", query: { women: '1' }, picked: women.value },
])
const conference = computed(() => (typeof route.query.conference === 'string' ? route.query.conference : ''))
/** The ones on this list, and the one picked on another list even if nobody from it is on this one. */
const conferenceChoices = computed(() => {
  const names = new Set([...(data.value?.rows ?? []).flatMap((r) => r.conference ?? []), conference.value])
  return [
    { label: 'All', title: 'All conferences', query: { conference: undefined }, picked: !conference.value },
    ...[...names].filter(Boolean).sort().map((c) => ({ label: c, query: { conference: c }, picked: c === conference.value })),
  ]
})
const { input: filter, value: term } = useQueryText('q')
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
        <ToggleLinks v-if="tab === 'teams'" label="Kind of racing" :choices="racingChoices" />
        <ToggleLinks label="Open or women's" :choices="womenChoices" />
        <ToggleLinks class="max-sm:order-last" label="Conference" :choices="conferenceChoices" />
        <label class="min-w-32 flex-1 sm:max-w-56">
          <span class="sr-only">Filter</span>
          <input v-model="filter" type="search" :placeholder="tab === 'teams' ? 'Filter teams…' : 'Filter sailors or teams…'" class="input w-full" />
        </label>
      </div>
      <p class="mb-1.5 text-[13px] text-slate-600">
        {{ about[list] }}
        <template v-if="!list.endsWith('crews')">100 points ahead means winning about 64% of the time.</template>
        <template v-if="data.previousDay"> +/− is since {{ dateRange(data.previousDay, data.previousDay) }}.</template>
        <template v-if="example">
          Results can't settle the exact order: {{ nameOf(example) }} {{ example.sailors.length > 1 ? 'are' : 'is' }} ranked {{ ordinal(example.position) }}, with an
          80% chance of belonging somewhere from {{ likelyWords(example) }}.
        </template>
      </p>
      <RankingTable :list="list" :rows="shown" :conference="conference" :previous-day="data.previousDay" />
      <p v-if="matching.length > shown.length" class="mt-1.5 text-[13px] text-slate-600">
        The top {{ TOP }} of {{ matching.length }}.
        <NuxtLink :to="{ query: { ...route.query, all: '1' } }" replace>Show all</NuxtLink>
      </p>
    </template>
  </div>
</template>
