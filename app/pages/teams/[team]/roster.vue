<script setup lang="ts">
import type { RosterRow } from '~~/shared/types/api'
import type { Column } from '~/types/table'

const route = useRoute()
const { data, error } = await useFetch(() => `/api/teams/${route.params.team}/roster`, {
  query: computed(() => (route.query.season ? { season: route.query.season } : {})),
})
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Team not found', fatal: true })
useSeoMeta({ title: () => (data.value ? `${data.value.team.schoolName} roster` : 'Roster') })

const columns: Column<RosterRow>[] = [
  { key: 'name', label: 'Sailor', sort: (s) => s.name.split(' ').reverse().join(' ') },
  { key: 'gradYear', label: 'Class', sort: (s) => s.gradYear, align: 'right' },
  { key: 'regattas', label: 'Regattas', shortLabel: 'Regs', sort: (s) => s.regattas, align: 'right' },
  { key: 'skipperRaces', label: 'Skipper races', shortLabel: 'Skip', sort: (s) => s.skipperRaces, align: 'right' },
  { key: 'crewRaces', label: 'Crew races', shortLabel: 'Crew', sort: (s) => s.crewRaces, align: 'right' },
]
const dash = (n: number) => (n ? String(n) : '–')
</script>

<template>
  <div v-if="data">
    <TeamHeader :team="data.team" :season="data.season" :seasons="data.seasons" />

    <section>
      <SectionHeading>
        {{ data.season.name }}
        <span class="font-normal normal-case">{{ data.roster.length }} sailors</span>
      </SectionHeading>
      <DataTable
        v-if="data.roster.length"
        fit
        :columns="columns"
        :rows="data.roster"
        :row-key="(s) => s.slug"
        :row-link="(s) => `/profile/${s.slug}`"
      >
        <template #cell-name="{ row }">
          <NuxtLink :to="`/profile/${row.slug}`" class="font-medium sm:whitespace-nowrap">{{ row.name }}</NuxtLink>
        </template>
        <template #cell-gradYear="{ row }"><span class="text-slate-600 tabular-nums">{{ row.gradYear ?? '–' }}</span></template>
        <template #cell-regattas="{ row }"><span class="tabular-nums">{{ dash(row.regattas) }}</span></template>
        <template #cell-skipperRaces="{ row }"><span class="tabular-nums">{{ dash(row.skipperRaces) }}</span></template>
        <template #cell-crewRaces="{ row }"><span class="tabular-nums">{{ dash(row.crewRaces) }}</span></template>
      </DataTable>
      <p v-else class="text-[13px] text-slate-500">No roster for {{ data.season.name }}.</p>
    </section>
  </div>
</template>
