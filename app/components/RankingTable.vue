<script setup lang="ts">
import type { RankingRow } from '~~/shared/types/api'
import { isTeamList, likelyText, ratingText, type RankingList } from '~~/shared/utils/rankings'
import type { Column } from '~/types/table'

/**
 * One ranking. On phones the range bar, conference and races drop out, and a sailor's team moves under
 * their name.
 */
const props = defineProps<{
  list: RankingList
  rows: RankingRow[]
  /** The day of the rankings before, or null if these are the first: then there's no change to show. */
  previousDay: string | null
}>()

const teams = computed(() => isTeamList(props.list))
const names = (r: RankingRow) => r.sailors.map((s) => s.name).join(' ')
const columns = computed((): Column<RankingRow>[] => [
  { key: 'position', label: '#', sort: (r) => r.position, align: 'right' },
  ...(props.previousDay
    ? [{ key: 'change', label: 'Change', shortLabel: '+/−', sort: (r: RankingRow) => (r.previous == null ? null : r.previous - r.position), firstDir: 'desc' as const, align: 'right' as const }]
    : []),
  ...(teams.value
    ? [{ key: 'team', label: 'Team', sort: (r: RankingRow) => r.team.schoolName, class: 'w-full sm:w-auto' }]
    : [
        { key: 'sailor', label: props.list === 'pairs' ? 'Skipper and crew' : 'Sailor', sort: names, class: 'w-full sm:w-auto' },
        { key: 'team', label: 'Team', sort: (r: RankingRow) => r.team.schoolName, class: 'hidden sm:table-cell' },
      ]),
  { key: 'conference', label: 'Conf', sort: (r) => r.conference, class: 'hidden md:table-cell' },
  { key: 'rating', label: 'Rating', sort: (r) => r.rating, firstDir: 'desc', align: 'right' },
  // Takes the width the others don't need, for longer bars.
  { key: 'range', label: 'Likely range', class: 'hidden w-full min-w-32 sm:table-cell' },
  { key: 'likely', label: 'Likely place', shortLabel: 'Likely', sort: (r) => r.best, align: 'right' },
  ...(teams.value ? [] : [{ key: 'races', label: 'Races', sort: (r: RankingRow) => r.races, firstDir: 'desc' as const, align: 'right' as const, class: 'hidden sm:table-cell' }]),
])

/** The ends of the bars' scale: the lowest and highest any row shown could likely be. */
const from = computed(() => Math.min(...props.rows.map((r) => r.rating - r.margin)))
const to = computed(() => Math.max(...props.rows.map((r) => r.rating + r.margin)))

const teamPath = (r: RankingRow) => `/teams/${r.team.slug}/rankings`
const rowLink = computed(() =>
  props.list === 'pairs' ? undefined : (r: RankingRow) => (teams.value ? teamPath(r) : `/profile/${r.sailors[0]!.slug}`),
)
</script>

<template>
  <DataTable :columns="columns" :rows="rows" :row-key="(r) => `${r.team.slug}/${r.sailors.map((s) => s.slug).join('/')}`" :row-link="rowLink">
    <template #cell-position="{ row }"><span class="font-semibold tabular-nums">{{ row.position }}</span></template>
    <template #cell-change="{ row }"><RankChange :position="row.position" :previous="row.previous" :back="row.back" /></template>
    <template #cell-sailor="{ row }">
      <span class="block sm:whitespace-nowrap">
        <template v-for="(s, i) in row.sailors" :key="s.slug"
          ><span v-if="i" class="text-slate-400"> / </span><NuxtLink :to="`/profile/${s.slug}`" class="font-medium">{{ s.name }}</NuxtLink></template
        >
      </span>
      <TeamLink :team="row.team" :to="teamPath(row)" size="xs" class="text-xs sm:!hidden" />
    </template>
    <template #cell-team="{ row }"><span class="sm:whitespace-nowrap"><TeamLink :team="row.team" :to="teamPath(row)" stack /></span></template>
    <template #cell-conference="{ row }"><span class="text-slate-600">{{ row.conference ?? '–' }}</span></template>
    <template #cell-rating="{ row }">
      <span class="whitespace-nowrap tabular-nums">
        {{ ratingText(row.rating, list) }} <span class="text-xs text-slate-500">±{{ Math.round(row.margin) }}</span>
      </span>
    </template>
    <template #cell-range="{ row }"><RankingRange :rating="row.rating" :margin="row.margin" :from="from" :to="to" /></template>
    <template #cell-likely="{ row }"><span class="whitespace-nowrap text-slate-600 tabular-nums">{{ likelyText(row) }}</span></template>
    <template #cell-races="{ row }"><span class="text-slate-600 tabular-nums">{{ row.races }}</span></template>
    <template #empty>Nobody matches.</template>
  </DataTable>
</template>
