<script setup lang="ts">
import { championshipPath } from '~~/shared/championships/names'
import { academicYear } from '~~/shared/utils/format'
import { useSeason, useSeasons } from '~/services/seasons'
import { isSeasonSlug } from '~/utils/routes'

definePageMeta({ validate: (route) => isSeasonSlug(route.params.season) })

const route = useRoute()
const season = computed(() => String(route.params.season))
const { data, error } = await useSeason(season)
if (error.value) throw createError({ statusCode: 404, statusMessage: 'Season not found', fatal: true })
const { data: seasons } = await useSeasons()

useSeoMeta({ title: () => data.value?.season.name ?? 'Season' })

/** `?racing=fleet` or `team`: only offered when the season has both. */
const kinds = [
  { value: undefined, label: 'All' },
  { value: 'fleet', label: 'Fleet racing' },
  { value: 'team', label: 'Team racing' },
] as const
const isTeam = (r: { scoring: string }) => r.scoring === 'team'
const both = computed(() => !!data.value?.regattas.some(isTeam) && !data.value.regattas.every(isTeam))
const racing = computed(() => (both.value ? kinds.find((k) => k.value === route.query.racing)?.value : undefined))
const regattas = computed(() => (data.value?.regattas ?? []).filter((r) => !racing.value || isTeam(r) === (racing.value === 'team')))
</script>

<template>
  <div v-if="data">
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h1 class="text-xl font-bold tracking-tight">
        {{ data.season.name }}
        <span class="ml-1 text-sm font-normal text-slate-500">
          {{ regattas.length }} regattas · <NuxtLink :to="championshipPath(academicYear(data.season.slug))" class="whitespace-nowrap">National championships</NuxtLink>
        </span>
      </h1>
      <SeasonPicker v-if="seasons" :seasons="seasons" :current="data.season.slug" />
    </div>
    <nav v-if="both" class="mb-2 inline-flex overflow-hidden rounded border border-slate-300 text-[13px]" aria-label="Kind of racing">
      <NuxtLink
        v-for="k in kinds"
        :key="k.label"
        :to="{ query: { ...route.query, racing: k.value } }"
        replace
        class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline"
        :class="k.value === racing ? 'bg-brand !text-white' : 'bg-surface text-slate-700 hover:bg-slate-50'"
        :aria-current="k.value === racing ? 'true' : undefined"
        >{{ k.label }}</NuxtLink
      >
    </nav>
    <RegattaTable :regattas="regattas" show-status group-by-week />
  </div>
</template>
