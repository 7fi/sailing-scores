<script setup lang="ts">
import type { RegattaSummary } from '~~/shared/types/api'
import type { Column } from '~/types/table'
import { dateRange } from '~~/shared/utils/format'
import { weekOf } from '~~/shared/utils/weekend'
import { regattaTypeLabels } from '~/utils/labels'

const props = withDefaults(
  defineProps<{
    regattas: RegattaSummary[]
    showYear?: boolean
    showStatus?: boolean
    comfortable?: boolean
    /** Header row above each Monday–Sunday week. */
    groupByWeek?: boolean
    /** None of them have started, so there are no places to show. */
    coming?: boolean
  }>(),
  { showYear: false, showStatus: false, comfortable: false, groupByWeek: false, coming: false },
)

const byWeek = {
  by: (r: RegattaSummary) => weekOf(r.startDate).start,
  label: (r: RegattaSummary, n: number) => {
    const w = weekOf(r.startDate)
    return `${dateRange(w.start, w.end, props.showYear)} · ${n} ${n === 1 ? 'regatta' : 'regattas'}`
  },
  sorts: ['date'],
}

/** Those entered, or before that those scheduled; null when nobody is yet. */
const teams = (r: RegattaSummary) => r.entryCount || r.scheduledCount || null

const route = useRoute()
/** Only a season's list has these, and only since there are ratings. A phone has room for them only when they're what it's sorted by. */
const rated = computed(() => props.regattas.some((r) => r.strength != null))

const columns = computed<Column<RegattaSummary>[]>(() => [
  // Widths are hints so that stacked tables (home page, one per weekend) line up. A phone has no room for the
  // columns after the date: the name takes what the date leaves, and what they say goes on a line under both.
  { key: 'name', label: 'Regatta', sort: (r) => r.name, class: 'max-sm:w-full max-sm:max-w-0 max-sm:align-top sm:w-[34%]' },
  { key: 'host', label: 'Host', sort: (r) => r.hosts[0]?.schoolName ?? null, class: 'hidden w-[26%] md:table-cell' },
  { key: 'type', label: 'Type', sort: (r) => r.type, class: 'hidden 2xl:table-cell' },
  { key: 'teams', label: 'Teams', sort: teams, firstDir: 'desc', align: 'right', class: 'hidden w-16 lg:table-cell' },
  ...(rated.value
    ? [{ key: 'strength', label: 'Strength', sort: (r: RegattaSummary) => r.strength ?? null, firstDir: 'desc' as const, align: 'right' as const, class: route.query.sort === 'strength' ? 'w-20 max-sm:align-top' : 'hidden w-20 sm:table-cell' }]
    : []),
  { key: 'date', label: 'Date', sort: (r) => r.startDate, class: 'whitespace-nowrap max-sm:min-w-23 max-sm:align-top sm:w-28' },
  ...(props.showStatus
    ? [{ key: 'status', label: 'Status', sort: (r: RegattaSummary) => r.status, class: 'hidden w-28 sm:table-cell' }]
    : []),
  ...(props.coming ? [] : [{ key: 'leader', label: 'First', sort: (r: RegattaSummary) => r.leader?.schoolName ?? null, class: 'hidden w-14 sm:table-cell' }]),
])
</script>

<template>
  <DataTable
    :columns="columns"
    :rows="regattas"
    :row-key="(r) => r.id"
    :row-link="(r) => `/${r.season}/${r.slug}`"
    :comfortable="comfortable"
    :group="groupByWeek ? byWeek : undefined"
  >
    <template #cell-name="{ row }">
      <NuxtLink :to="`/${row.season}/${row.slug}`" class="font-medium lg:whitespace-nowrap">{{ row.name }}</NuxtLink>
      <!-- Most are called "… Team Race". -->
      <span v-if="row.scoring === 'team' && !/team rac/i.test(row.name)" class="ml-1.5 text-xs whitespace-nowrap text-slate-500">Team racing</span>
      <span v-else-if="row.singlehanded && !/single\s?-?hand/i.test(row.name)" class="ml-1.5 text-xs whitespace-nowrap text-slate-500">Singlehanded</span>
      <RegattaLeader :regatta="row" class="sm:hidden" />
    </template>
    <template #cell-host="{ row }">
      <span class="flex max-w-48 items-center gap-1">
        <TeamBurgee v-for="h in row.hosts" :key="h.slug" :slug="h.slug" size="xs" :label="h.schoolName" />
        <span class="truncate text-slate-600">{{ row.hosts.map((h) => h.schoolName).join(', ') }}</span>
      </span>
    </template>
    <template #cell-type="{ row }"
      ><span class="whitespace-nowrap text-slate-600">{{ regattaTypeLabels[row.type] }}</span></template
    >
    <template #cell-teams="{ row }"
      ><span class="text-slate-600 tabular-nums">{{ teams(row) ?? '–' }}</span></template
    >
    <template #cell-strength="{ row }"
      ><span class="text-slate-600 tabular-nums" title="The average rating of its skippers">{{ row.strength ?? '–' }}</span></template
    >
    <template #cell-date="{ row }"
      ><span class="whitespace-nowrap text-slate-600">{{ dateRange(row.startDate, row.endDate, showYear) }}</span>
      <StatusLabel :status="row.status" class="block text-xs leading-4 sm:hidden" />
    </template>
    <template #cell-status="{ row }"><StatusLabel :status="row.status" /></template>
    <template #cell-leader="{ row }">
      <TeamBurgee v-if="row.leader" :slug="row.leader.slug" size="sm" />
      <span v-else class="text-slate-400">–</span>
    </template>
  </DataTable>
</template>
