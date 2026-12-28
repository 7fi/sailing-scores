<script setup lang="ts">
import { matchTeams } from '~~/shared/utils/teamNames'
import { useTeams } from '~/services/teams'

const { data: teams } = await useTeams()
const route = useRoute()
// The filter and the checkbox live in the URL (?q=, ?all=1), so a reload shows the same list.
const { input: filter, value: term } = useQueryText('q')
// On by default; `?all=1` shows every team.
const recentOnly = computed({
  get: () => route.query.all !== '1',
  set: (on) => navigateTo({ query: { ...route.query, all: on ? undefined : '1' } }, { replace: true }),
})

const matching = computed(() => {
  const all = teams.value ?? []
  const matches = new Set(matchTeams(all, term.value))
  return all.filter((t) => matches.has(t))
})
const shown = computed(() => (recentOnly.value ? matching.value.filter((t) => t.recent) : matching.value))
const hiddenMatches = computed(() => matching.value.length - shown.value.length)

const groups = computed(() => {
  const list = shown.value
  const map = new Map<string, { name: string; teams: typeof list }>()
  for (const t of list) {
    const key = t.conference?.abbreviation ?? 'Independent'
    if (!map.has(key)) map.set(key, { name: t.conference?.name ?? 'Independent', teams: [] })
    map.get(key)!.teams.push(t)
  }
  return [...map.entries()].map(([abbr, g]) => ({ abbr, ...g }))
})
useSeoMeta({ title: 'Teams' })
</script>

<template>
  <div>
    <div class="mb-2 flex flex-wrap items-baseline justify-between gap-2">
      <h1 class="text-xl font-bold tracking-tight">
        Teams <span class="ml-1 text-sm font-normal text-slate-500">{{ shown.length }}</span>
      </h1>
      <div class="flex w-full flex-wrap items-center gap-x-4 gap-y-1.5 sm:w-auto">
        <label class="flex items-center gap-1.5 text-[13px] text-slate-600">
          <input v-model="recentOnly" type="checkbox" class="accent-navy-700" />
          Sailed in the last 2 seasons
        </label>
        <label class="w-full sm:w-56">
          <span class="sr-only">Filter teams</span>
          <input
            v-model="filter"
            type="search"
            placeholder="Filter teams…"
            class="w-full rounded border border-slate-300 bg-surface px-2 py-1 text-sm focus:border-navy-500 focus:outline-none"
          />
        </label>
      </div>
    </div>
    <div class="space-y-3">
      <section v-for="g in groups" :key="g.abbr">
        <SectionHeading>
          {{ g.abbr }} <span class="font-normal normal-case">{{ g.name }} · {{ g.teams.length }}</span>
        </SectionHeading>
        <!-- Each cell draws its own right and bottom rule; the list's border hides the outer ones. -->
        <ul
          class="grid overflow-hidden rounded border border-slate-200 bg-surface text-[13px] leading-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          <li
            v-for="t in g.teams"
            :key="t.slug"
            class="row -mr-px -mb-px flex items-center gap-1.5 border-r border-b border-slate-200 px-2 py-1"
          >
            <RowLink :to="`/teams/${t.slug}`" />
            <TeamBurgee :slug="t.slug" />
            <NuxtLink :to="`/teams/${t.slug}`" class="truncate">{{ t.schoolName }}</NuxtLink>
            <span class="ml-auto shrink-0 pl-2 text-xs text-slate-500">{{ t.nickname }}</span>
          </li>
        </ul>
      </section>
    </div>
    <p v-if="!groups.length" class="text-[13px] text-slate-500">
      No teams match “{{ term }}”<template v-if="hiddenMatches">
        that sailed in the last 2 seasons.
        <button type="button" class="btn-link" @click="recentOnly = false">
          Show {{ hiddenMatches }} older {{ hiddenMatches === 1 ? 'team' : 'teams' }}
        </button></template
      ><template v-else>.</template>
    </p>
  </div>
</template>
