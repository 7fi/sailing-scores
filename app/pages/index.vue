<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'

const { data, refresh } = await useFetch('/api/regattas/recent')
const { data: seasons } = await useFetch('/api/seasons')
useLiveRefresh(refresh, () => !!data.value?.weeks.some((w) => w.regattas.some((r) => r.status === 'in_progress')))
useSeoMeta({ title: 'Regattas' })
</script>

<template>
  <div v-if="data" class="space-y-6">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <h1 class="text-xl font-bold tracking-tight">Regattas</h1>
      <div v-if="data.season" class="flex items-center gap-3 text-[13px]">
        <NuxtLink :to="`/${data.season.slug}`">All {{ data.season.name }} regattas</NuxtLink>
        <SeasonPicker v-if="seasons?.length" :seasons="seasons" :current="data.season.slug" />
      </div>
    </div>

    <section v-for="week in data.weeks" :key="week.saturday">
      <h2 class="mb-1.5 flex items-baseline gap-2">
        <span class="text-base font-semibold text-slate-900">{{ week.label }}</span>
        <span class="text-[13px] text-slate-500">{{ dateRange(week.saturday, week.sunday, week.withYear) }}</span>
      </h2>
      <RegattaTable v-if="week.regattas.length" :regattas="week.regattas" show-status comfortable />
      <p v-else class="text-[13px] text-slate-500">No regattas scheduled.</p>
    </section>
  </div>
</template>
