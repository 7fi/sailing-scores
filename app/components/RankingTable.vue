<script setup lang="ts">
import type { RankingRow } from '~~/shared/types/api'
import { isTeamList, ratingText, type RankingList } from '~~/shared/utils/rankings'
import type { Column } from '~/types/table'

/**
 * One ranking: who, then how sure it is, then the rating at the end. Within a conference it has their
 * position there and nationally. On phones the conference, the races and (within a conference) the change
 * drop out, and a sailor's team moves under their name.
 */
const props = defineProps<{
  list: RankingList
  rows: RankingRow[]
  /** The conference the rows are from, or '' for all of them. */
  conference: string
  /** The day of the rankings before, or null if these are the first: then there's no change to show. */
  previousDay: string | null
}>()

const teams = computed(() => isTeamList(props.list))
const names = (r: RankingRow) => r.sailors.map((s) => s.name).join(' ')
const columns = computed((): Column<RankingRow>[] => [
  ...(props.conference ? [{ key: 'conferencePosition', label: props.conference, shortLabel: '#', sort: (r: RankingRow) => r.conferencePosition, align: 'right' as const, class: 'w-px' }] : []),
  { key: 'position', label: props.conference ? 'National' : '#', shortLabel: props.conference ? 'Nat' : undefined, sort: (r) => r.position, align: 'right', class: 'w-px' },
  ...(props.previousDay
    ? [{ key: 'change', label: '+/−', sort: (r: RankingRow) => (r.previous == null ? null : r.previous - r.position), firstDir: 'desc' as const, align: 'right' as const, class: props.conference ? 'w-px hidden sm:table-cell' : 'w-px' }]
    : []),
  ...(teams.value
    ? [{ key: 'team', label: 'Team', sort: (r: RankingRow) => r.team.schoolName, class: props.conference ? '' : 'md:w-px' }]
    : [
        { key: 'sailor', label: props.list.endsWith('pairs') ? 'Skipper and crew' : 'Sailor', sort: names },
        { key: 'team', label: 'Team', sort: (r: RankingRow) => r.team.schoolName, class: 'hidden sm:table-cell' },
      ]),
  ...(props.conference ? [] : [{ key: 'conference', label: 'Conf', sort: (r: RankingRow) => r.conference, class: 'hidden md:table-cell' }]),
  ...(teams.value ? [] : [{ key: 'races', label: 'Races', sort: (r: RankingRow) => r.races, firstDir: 'desc' as const, align: 'right' as const, class: 'hidden sm:table-cell' }]),
  { key: 'likely', label: 'Likely between', shortLabel: 'Likely', sort: (r) => r.best, class: 'sm:w-60' },
  { key: 'rating', label: 'Rating', sort: (r) => r.rating, firstDir: 'desc', align: 'right', class: 'w-px' },
])

/** The scale of the bars: the best and worst place any row shown could likely be. */
const first = computed(() => Math.min(...props.rows.map((r) => Math.min(r.best, r.position))))
const last = computed(() => Math.max(...props.rows.map((r) => Math.max(r.worst, r.position))))

const teamPath = (r: RankingRow) => `/teams/${r.team.slug}/roster`
const rowLink = computed(() =>
  props.list.endsWith('pairs') ? undefined : (r: RankingRow) => (teams.value ? teamPath(r) : `/profile/${r.sailors[0]!.slug}`),
)
</script>

<template>
  <DataTable :class="teams ? 'md:max-w-3xl' : 'lg:max-w-5xl'" :columns="columns" :rows="rows" :row-key="(r) => `${r.team.slug}/${r.sailors.map((s) => s.slug).join('/')}`" :row-link="rowLink">
    <template #cell-conferencePosition="{ row }"><span class="font-semibold tabular-nums">{{ row.conferencePosition }}</span></template>
    <template #cell-position="{ row }"><span class="tabular-nums" :class="conference ? 'text-slate-600' : 'font-semibold'">{{ row.position }}</span></template>
    <template #cell-change="{ row }"><RankChange :position="row.position" :previous="row.previous" :back="row.back" /></template>
    <template #cell-sailor="{ row }">
      <span class="block sm:whitespace-nowrap">
        <template v-for="(s, i) in row.sailors" :key="s.slug"
          ><span v-if="i" class="text-slate-400"> / </span><NuxtLink :to="`/profile/${s.slug}`" class="font-medium">{{ s.name }}</NuxtLink></template
        >
      </span>
      <TeamLink :team="row.team" :to="teamPath(row)" size="xs" stack class="text-xs sm:!hidden" />
    </template>
    <template #cell-team="{ row }"><span class="sm:whitespace-nowrap"><TeamLink :team="row.team" :to="teamPath(row)" stack /></span></template>
    <template #cell-conference="{ row }"><span class="text-slate-600">{{ row.conference ?? '–' }}</span></template>
    <template #cell-rating="{ row }"><span class="tabular-nums">{{ ratingText(row.rating, list) }}</span></template>
    <template #cell-likely="{ row }"><RankingRange :position="row.position" :best="row.best" :worst="row.worst" :first="first" :last="last" /></template>
    <template #cell-races="{ row }"><span class="text-slate-600 tabular-nums">{{ row.races }}</span></template>
    <template #empty>Nobody matches.</template>
  </DataTable>
</template>
