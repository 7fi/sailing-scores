<script setup lang="ts">
import type { TeamRankedSailor } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { RACES_TO_BE_RANKED, ratingText } from '~~/shared/utils/rankings'
import type { Column } from '~/types/table'
import { useTeamRankings } from '~/services/rankings'

const route = useRoute()
const { asked, go } = useRankingDay()
const { data, error } = await useTeamRankings(() => String(route.params.team), asked)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Team not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `${data.value.team.schoolName} rankings` : 'Rankings') })

const rankings = computed(() => data.value?.rankings)
const roles = computed(() => [
  { list: 'skippers' as const, label: 'Skippers', sailors: rankings.value?.skippers ?? [] },
  { list: 'crews' as const, label: 'Crews', sailors: rankings.value?.crews ?? [] },
])
type Pair = NonNullable<typeof rankings.value>['pairs'][number]

/** The place on the women's list has a column when any of them have one. */
const columnsFor = <T extends { womensPosition: number | null }>(rows: T[], who: Column<T>): Column<T>[] => [
  { key: 'position', label: '#', align: 'right', class: 'w-px' },
  who,
  ...(rows.some((r) => r.womensPosition) ? [{ key: 'womensPosition', label: "Women's", align: 'right' as const }] : []),
  { key: 'rating', label: 'Rating', align: 'right' },
  { key: 'races', label: 'Races', align: 'right' },
]
const sailorColumns = (rows: TeamRankedSailor[]) => columnsFor(rows, { key: 'sailor', label: 'Sailor', class: 'w-full' })
const pairColumns = (rows: Pair[]) => columnsFor(rows, { key: 'pair', label: 'Skipper and crew', class: 'w-full' })
</script>

<template>
  <div v-if="data && rankings">
    <TeamHeader :team="data.team" />
    <RankingTimeline v-if="rankings.day" :day="rankings.day" :days="rankings.days" class="mb-3" />
    <p v-if="!rankings.records.length && !rankings.skippers.length && !rankings.crews.length" class="text-[13px] text-slate-500">
      {{ rankings.day ? `${data.team.schoolName} isn't in the rankings.` : 'There are no rankings yet.' }}
    </p>
    <div class="grid gap-x-4 gap-y-3 md:grid-cols-2">
      <RankingStanding v-for="r in rankings.records" :key="r.list" :record="r" :days="rankings.days" :day="rankings.day!" @pick="go($event, rankings.days)" />
    </div>
    <template v-if="rankings.skippers.length || rankings.crews.length">
      <p class="mt-4 mb-2 text-[13px] text-slate-600">
        <strong class="font-semibold text-slate-900">Sailors on {{ dateRange(rankings.day!, rankings.day!, true) }}</strong> · Places are national. Races are
        from the 12 months before, and it takes {{ RACES_TO_BE_RANKED }} to have a place.
      </p>
      <div class="grid items-start gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
        <template v-for="r in roles" :key="r.list">
          <section v-if="r.sailors.length" class="min-w-0">
            <SectionHeading><NuxtLink :to="`/rankings/${r.list}`">{{ r.label }}</NuxtLink></SectionHeading>
            <DataTable :columns="sailorColumns(r.sailors)" :rows="r.sailors" :row-key="(s) => s.sailor.slug" :row-link="(s) => `/profile/${s.sailor.slug}`">
              <template #cell-position="{ row }"><span class="font-semibold tabular-nums">{{ row.position ?? '–' }}</span></template>
              <template #cell-sailor="{ row }"><NuxtLink :to="`/profile/${row.sailor.slug}`" class="font-medium">{{ row.sailor.name }}</NuxtLink></template>
              <template #cell-womensPosition="{ row }"><span class="tabular-nums">{{ row.womensPosition }}</span></template>
              <template #cell-rating="{ row }"><span class="tabular-nums" :class="{ 'text-slate-500': !row.position }">{{ ratingText(row.rating, r.list) }}</span></template>
              <template #cell-races="{ row }"><span class="text-slate-600 tabular-nums">{{ row.races }}</span></template>
            </DataTable>
          </section>
        </template>
        <section v-if="rankings.pairs.length" class="min-w-0">
          <SectionHeading><NuxtLink to="/rankings/pairs">Pairs</NuxtLink></SectionHeading>
          <DataTable :columns="pairColumns(rankings.pairs)" :rows="rankings.pairs" :row-key="(p) => `${p.skipper.slug}/${p.crew.slug}`">
            <template #cell-position="{ row }"><span class="font-semibold tabular-nums">{{ row.position }}</span></template>
            <template #cell-pair="{ row }">
              <NuxtLink :to="`/profile/${row.skipper.slug}`">{{ row.skipper.name }}</NuxtLink
              ><span class="text-slate-400"> / </span><NuxtLink :to="`/profile/${row.crew.slug}`">{{ row.crew.name }}</NuxtLink>
            </template>
            <template #cell-womensPosition="{ row }"><span class="tabular-nums">{{ row.womensPosition }}</span></template>
            <template #cell-rating="{ row }"><span class="tabular-nums">{{ ratingText(row.rating, 'pairs') }}</span></template>
            <template #cell-races="{ row }"><span class="text-slate-600 tabular-nums">{{ row.races }}</span></template>
          </DataTable>
        </section>
      </div>
    </template>
  </div>
</template>
