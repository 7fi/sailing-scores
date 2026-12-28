<script setup lang="ts">
import type { TeamRankings, TeamSailor } from '~~/shared/types/api'
import { teamPreview } from '~~/shared/utils/linkPreview'
import { racesToBeRanked, ratingText } from '~~/shared/utils/rankings'
import type { Column } from '~/types/table'
import { useTeamRoster } from '~/services/teams'

/**
 * A team's skippers, crews and pairs with where they rank, and the team's own rankings over time. All of it is
 * for a season (`?season=`), or as of the day of a past ranking (`?day=`), picked on the timeline or a chart.
 */
const route = useRoute()
const { asked, go } = useRankingDay()
const season = () => (typeof route.query.season === 'string' ? route.query.season : undefined)
const { data, error } = await useTeamRoster(() => String(route.params.team), season, asked)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Team not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `${data.value.team.schoolName} roster` : 'Roster') })

const me = useMe()
const rankings = computed(() => data.value?.rankings)
/** The team's own places, on the day shown. */
const ranks = computed(() => rankings.value?.records.flatMap((r) => (r.now ? [{ list: r.list, position: r.now.position }] : [])))
useLinkPreview(() => data.value && teamPreview(data.value.team, { season: data.value.season.name, ranks: ranks.value ?? [] }, 'roster'))

const roles = computed(() => [
  { list: 'skippers' as const, label: 'Skippers', sailors: data.value?.skippers ?? [] },
  { list: 'crews' as const, label: 'Crews', sailors: data.value?.crews ?? [] },
])
/** On phones the class year and regattas drop out, so that names fit on a line. */
const columns = computed((): Column<TeamSailor>[] => [
  ...(rankings.value ? [{ key: 'position', label: '#', sort: (s: TeamSailor) => s.position, align: 'right' as const, class: 'w-px' }] : []),
  { key: 'sailor', label: 'Sailor', sort: (s) => s.sailor.name },
  { key: 'gradYear', label: 'Class', sort: (s) => s.gradYear, align: 'right', class: 'hidden sm:table-cell' },
  ...(rankings.value ? [{ key: 'rating', label: 'Rating', sort: (s: TeamSailor) => s.rating, firstDir: 'desc' as const, align: 'right' as const }] : []),
  { key: 'regattas', label: 'Regattas', sort: (s) => s.regattas, firstDir: 'desc', align: 'right', class: 'hidden sm:table-cell' },
  { key: 'races', label: 'Races', sort: (s) => s.races, firstDir: 'desc', align: 'right' },
  ...(me.value.user ? [{ key: 'follow', label: 'Follow', class: 'w-px' }] : []),
])
type Pair = TeamRankings['pairs'][number]
const pairColumns: Column<Pair>[] = [
  { key: 'position', label: '#', align: 'right', class: 'w-px' },
  { key: 'pair', label: 'Skipper and crew' },
  { key: 'rating', label: 'Rating', align: 'right' },
  { key: 'races', label: 'Races in 12 months', shortLabel: 'Races', align: 'right' },
]
const dash = (n: number) => (n ? String(n) : '–')
</script>

<template>
  <div v-if="data">
    <TeamHeader :team="data.team" :season="data.season" :seasons="data.seasons" :ranks="ranks" />
    <RankingTimeline v-if="rankings" :day="rankings.day" :days="rankings.days" class="mb-3" />

    <div class="flex flex-col gap-4">
      <!-- The team's own rankings: above the sailors, except on phones. -->
      <div v-if="rankings?.records.length" class="order-last grid gap-x-4 gap-y-3 md:order-none md:grid-cols-2" :class="{ 'xl:grid-cols-4': rankings.records.length > 2 }">
        <RankingStanding v-for="r in rankings.records" :key="r.list" :record="r" :days="rankings.days" :day="rankings.day" @pick="go($event, rankings.days)" />
      </div>

      <div class="grid items-start gap-x-4 gap-y-3 md:grid-cols-2">
        <section v-for="r in roles" :key="r.list" class="min-w-0">
          <SectionHeading>
            {{ r.label }}<span class="font-normal normal-case">{{ r.sailors.filter((s) => s.races).length }} in {{ data.season.name }}</span>
          </SectionHeading>
          <DataTable :columns="columns" :rows="r.sailors" :row-key="(s) => s.sailor.slug" :row-link="(s) => `/profile/${s.sailor.slug}`">
            <template #cell-position="{ row }"><span class="font-semibold tabular-nums">{{ row.position ?? '–' }}</span></template>
            <template #cell-sailor="{ row }"><NuxtLink :to="`/profile/${row.sailor.slug}`" class="font-medium">{{ row.sailor.name }}</NuxtLink></template>
            <template #cell-gradYear="{ row }"><span class="text-slate-600 tabular-nums">{{ row.gradYear ?? '–' }}</span></template>
            <template #cell-rating="{ row }">
              <span class="tabular-nums" :class="{ 'text-slate-500': !row.position }">{{ row.rating == null ? '–' : ratingText(row.rating, r.list) }}</span>
            </template>
            <template #cell-regattas="{ row }"><span class="text-slate-600 tabular-nums">{{ dash(row.regattas) }}</span></template>
            <template #cell-races="{ row }"><span class="tabular-nums">{{ dash(row.races) }}</span></template>
            <template #cell-follow="{ row }"><FollowButton :slug="row.sailor.slug" :name="row.sailor.name" text /></template>
            <template #empty>No {{ r.list }} in {{ data.season.name }}.</template>
          </DataTable>
        </section>
        <p v-if="rankings || data.others.length" class="-mt-1.5 text-xs md:col-span-2 text-slate-500">
          <template v-if="rankings">Places are national, and take {{ racesToBeRanked('skippers') }} races in 12 months.</template>
          <template v-if="data.others.length">
            Also on the roster:
            <template v-for="(s, i) in data.others" :key="s.slug">{{ i ? ', ' : '' }}<NuxtLink :to="`/profile/${s.slug}`">{{ s.name }}</NuxtLink></template
            >.
          </template>
        </p>
        <section v-if="rankings?.pairs.length" class="min-w-0">
          <SectionHeading>Pairs</SectionHeading>
          <DataTable :columns="pairColumns" :rows="rankings.pairs" :row-key="(p) => `${p.skipper.slug}/${p.crew.slug}`">
            <template #cell-position="{ row }"><span class="font-semibold tabular-nums">{{ row.position }}</span></template>
            <template #cell-pair="{ row }">
              <NuxtLink :to="`/profile/${row.skipper.slug}`">{{ row.skipper.name }}</NuxtLink
              ><span class="text-slate-400"> / </span><NuxtLink :to="`/profile/${row.crew.slug}`">{{ row.crew.name }}</NuxtLink>
            </template>
            <template #cell-rating="{ row }"><span class="tabular-nums">{{ ratingText(row.rating, 'pairs') }}</span></template>
            <template #cell-races="{ row }"><span class="text-slate-600 tabular-nums">{{ row.races }}</span></template>
          </DataTable>
        </section>
      </div>
    </div>
    <AskToManage :team="data.team" class="mt-4" />
  </div>
</template>
