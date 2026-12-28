<script setup lang="ts">
import type { TeamComing } from '~~/shared/types/schedule'
import type { Column } from '~/types/table'
import { eventDates } from '~~/shared/utils/calendar'
import { reportLabel, standingLabel } from '~~/shared/utils/schedule'

/** The regattas a team is scheduled for or an alternate for, soonest first. */
const props = defineProps<{ coming: TeamComing[] }>()

/** A season's worth would push the results down the page. */
const FEW = 8
const all = ref(false)
const rows = computed(() => (all.value ? props.coming : props.coming.slice(0, FEW)))

const columns: Column<TeamComing>[] = [
  { key: 'date', label: 'Date', class: 'w-px whitespace-nowrap' },
  { key: 'name', label: 'Regatta' },
  { key: 'host', label: 'Host', class: 'hidden md:table-cell' },
  { key: 'report', label: 'Report', class: 'hidden whitespace-nowrap sm:table-cell' },
  { key: 'standing', label: 'Berth', class: 'w-px whitespace-nowrap' },
]
</script>

<template>
  <section>
    <SectionHeading>
      Coming up <span class="font-normal normal-case">{{ coming.length }} {{ coming.length === 1 ? 'regatta' : 'regattas' }}</span>
    </SectionHeading>
    <DataTable :columns="columns" :rows="rows" :row-key="(c) => c.regatta.id" :row-link="(c) => `/${c.regatta.season}/${c.regatta.slug}`" fit>
      <template #cell-date="{ row }"><span class="text-slate-600 tabular-nums">{{ eventDates(row.regatta) }}</span></template>
      <template #cell-name="{ row }">
        <NuxtLink :to="`/${row.regatta.season}/${row.regatta.slug}`" class="font-medium">{{ row.regatta.name }}</NuxtLink>
        <span v-if="reportLabel(row, row.regatta)" class="block text-xs text-slate-500 sm:hidden">Report {{ reportLabel(row, row.regatta) }}</span>
      </template>
      <template #cell-host="{ row }">
        <span class="flex max-w-56 items-center gap-1">
          <TeamBurgee v-for="h in row.regatta.hosts" :key="h.slug" :slug="h.slug" size="xs" :label="h.schoolName" />
          <span class="truncate text-slate-600">{{ row.regatta.hosts.map((h) => h.schoolName).join(', ') }}</span>
        </span>
      </template>
      <template #cell-report="{ row }"><span class="text-slate-600">{{ reportLabel(row, row.regatta) }}</span></template>
      <template #cell-standing="{ row }">{{ standingLabel(row) ?? 'Scheduled' }}</template>
    </DataTable>
    <p v-if="coming.length > FEW" class="mt-1 text-[13px]">
      <button type="button" class="btn-link" @click="all = !all">{{ all ? 'Show fewer' : `Show all ${coming.length}` }}</button>
    </p>
  </section>
</template>
