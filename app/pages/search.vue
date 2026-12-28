<script setup lang="ts">
import { useSiteSearch } from '~/services/search'
import type { SearchKind } from '~~/shared/types/api'
import { dateRange, seasonName } from '~~/shared/utils/format'

const route = useRoute()
const q = computed(() => (typeof route.query.criteria === 'string' ? route.query.criteria : ''))
const KINDS: Record<SearchKind, string> = { teams: 'Teams', sailors: 'Sailors', regattas: 'Regattas', venues: 'Venues' }
/** `?all=sailors` lists every match of one kind, not just the first few. */
const all = computed(() => (Object.keys(KINDS) as SearchKind[]).find((k) => k === route.query.all))

const { data, status } = await useSiteSearch(q, all)

const total = computed(() => Object.values(data.value?.totals ?? {}).reduce((sum, n) => sum + n, 0))
const shown = computed(() => (Object.keys(KINDS) as SearchKind[]).filter((k) => data.value?.[k].length && (!all.value || all.value === k)))
useSeoMeta({ title: () => (q.value ? `Search: ${q.value}` : 'Search') })
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h1 class="text-xl font-bold tracking-tight">Search</h1>
      <div class="w-full max-w-md"><SearchBox :initial="q" autofocus /></div>
      <p v-if="q && status !== 'pending'" class="text-[13px] text-slate-500">
        {{ total ? `${total.toLocaleString()} ${total === 1 ? 'result' : 'results'} for “${q}”` : `No results for “${q}”` }}
        <NuxtLink v-if="all && total" :to="{ query: { criteria: q } }" class="ml-1">All kinds</NuxtLink>
      </p>
    </div>

    <p v-if="!q" class="text-slate-500">Search for a regatta, team, sailor or venue.</p>
    <p v-else-if="!total && status !== 'pending'" class="text-[13px] text-slate-500">
      Sailors are found by the start of any name, with a team's name if you like (anderson tufts), and teams by name or abbreviation (URI).
    </p>

    <div v-else-if="data" class="grid grid-cols-1 gap-3" :class="{ 'md:grid-cols-2 xl:grid-cols-4': !all }">
      <section v-for="kind in shown" :key="kind" class="min-w-0" :class="{ 'max-w-xl': all }">
        <SectionHeading>
          {{ KINDS[kind] }}
          <span class="font-normal normal-case">
            {{ data[kind].length < data.totals[kind] ? `${data[kind].length} of ${data.totals[kind].toLocaleString()}` : data.totals[kind] }}
          </span>
        </SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <template v-if="kind === 'regattas'">
            <li v-for="r in data.regattas" :key="`${r.season}/${r.slug}`" class="row px-2 py-1">
              <RowLink :to="`/${r.season}/${r.slug}`" />
              <span class="flex items-baseline justify-between gap-2">
                <NuxtLink :to="`/${r.season}/${r.slug}`" class="truncate font-medium">{{ r.name }}</NuxtLink>
                <span class="shrink-0 text-xs text-slate-500">{{ seasonName(r.season) }} · {{ dateRange(r.startDate, r.startDate) }}</span>
              </span>
              <span class="flex justify-between gap-2 sm:hidden">
                <RegattaLeader :regatta="r" />
                <StatusLabel :status="r.status" class="shrink-0 text-xs leading-4" />
              </span>
            </li>
          </template>
          <template v-else-if="kind === 'teams'">
            <li v-for="t in data.teams" :key="t.slug" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/teams/${t.slug}`" />
              <TeamLink :team="t" />
              <span class="ml-auto shrink-0 text-xs text-slate-500">{{ t.nickname }}</span>
            </li>
          </template>
          <template v-else-if="kind === 'sailors'">
            <li v-for="s in data.sailors" :key="s.slug" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/profile/${s.slug}`" />
              <NuxtLink :to="`/profile/${s.slug}`" class="shrink-0 font-medium">{{ s.name }}</NuxtLink>
              <span v-if="s.gradYear" class="text-xs text-slate-400">{{ s.gradYear }}</span>
              <span v-if="s.team" class="ml-auto inline-flex min-w-0 items-center gap-1 text-xs text-slate-500">
                <TeamBurgee :slug="s.team.slug" size="xs" />
                <span class="truncate">{{ s.team.schoolName }}</span>
              </span>
              <span class="shrink-0" :class="{ 'ml-auto': !s.team }"><FollowButton :slug="s.slug" :name="s.name" text /></span>
            </li>
          </template>
          <template v-else>
            <li v-for="v in data.venues" :key="v.slug" class="row flex items-baseline justify-between gap-2 px-2 py-1">
              <RowLink :to="`/venue/${v.slug}`" />
              <NuxtLink :to="`/venue/${v.slug}`" class="truncate font-medium">{{ v.name }}</NuxtLink>
              <span v-if="v.city" class="shrink-0 text-xs text-slate-500">{{ v.city }}</span>
            </li>
          </template>
        </ul>
        <p v-if="data[kind].length < data.totals[kind]" class="mt-1 text-[13px]">
          <NuxtLink v-if="!all" :to="{ query: { criteria: q, all: kind } }">
            {{ data.totals[kind] > 500 ? 'Show 500' : `Show all ${data.totals[kind]}` }}
          </NuxtLink>
          <span v-else class="text-slate-500">Add another word to narrow it down.</span>
        </p>
      </section>
    </div>
  </div>
</template>
