<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'
import { useSeasons } from '~/services/seasons'

const { data: seasons } = await useSeasons()
useSeoMeta({ title: 'Seasons' })
</script>

<template>
  <div>
    <h1 class="mb-2 text-xl font-bold tracking-tight">Seasons</h1>
    <DataTable
      fit
      :rows="seasons ?? []"
      :row-key="(s) => s.slug"
      :row-link="(s) => `/${s.slug}`"
      :columns="[
        { key: 'name', label: 'Season' },
        { key: 'dates', label: 'Dates' },
        { key: 'count', label: 'Regattas', align: 'right' },
      ]"
    >
      <template #cell-name="{ row }"><NuxtLink :to="`/${row.slug}`" class="font-medium">{{ row.name }}</NuxtLink></template>
      <template #cell-dates="{ row }"><span class="text-slate-600">{{ dateRange(row.startDate, row.endDate, true) }}</span></template>
      <template #cell-count="{ row }"><span class="tabular-nums">{{ row.regattaCount }}</span></template>
    </DataTable>
  </div>
</template>
