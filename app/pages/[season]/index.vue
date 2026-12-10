<script setup lang="ts">
import { useSeason, useSeasons } from '~/services/seasons'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const season = computed(() => String(route.params.season))
const { data, error } = await useSeason(season)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Season not found', fatal: true })
const { data: seasons } = await useSeasons()

useSeoMeta({ title: () => data.value?.season.name ?? 'Season' })
</script>

<template>
  <div v-if="data">
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h1 class="text-xl font-bold tracking-tight">
        {{ data.season.name }}
        <span class="ml-1 text-sm font-normal text-slate-500">{{ data.regattas.length }} regattas</span>
      </h1>
      <SeasonPicker v-if="seasons" :seasons="seasons" :current="data.season.slug" />
    </div>
    <RegattaTable :regattas="data.regattas" show-status group-by-week />
  </div>
</template>
