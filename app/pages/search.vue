<script setup lang="ts">
import { useSiteSearch } from '~/services/search'
import { dateRange, seasonName } from '~~/shared/utils/format'

const route = useRoute()
const q = computed(() => (typeof route.query.criteria === 'string' ? route.query.criteria : ''))

const { data, status } = await useSiteSearch(q)

const total = computed(() =>
  data.value ? data.value.regattas.length + data.value.teams.length + data.value.sailors.length + data.value.venues.length : 0,
)
useSeoMeta({ title: () => (q.value ? `Search: ${q.value}` : 'Search') })
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h1 class="text-xl font-bold tracking-tight">Search</h1>
      <div class="w-full max-w-md"><SearchBox :initial="q" autofocus /></div>
      <p v-if="q && status !== 'pending'" class="text-[13px] text-slate-500">
        {{ total ? `${total} ${total === 1 ? 'result' : 'results'} for “${q}”` : `No results for “${q}”` }}
      </p>
    </div>

    <p v-if="!q" class="text-slate-500">Search for a regatta, team, sailor or venue.</p>

    <div v-else-if="data && total" class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
      <section v-if="data.regattas.length">
        <SectionHeading>Regattas</SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="r in data.regattas" :key="`${r.season}/${r.slug}`" class="row flex items-baseline justify-between gap-2 px-2 py-1">
            <RowLink :to="`/${r.season}/${r.slug}`" />
            <NuxtLink :to="`/${r.season}/${r.slug}`" class="truncate font-medium">{{ r.name }}</NuxtLink>
            <span class="shrink-0 text-xs text-slate-500">{{ seasonName(r.season) }} · {{ dateRange(r.startDate, r.startDate) }}</span>
          </li>
        </ul>
      </section>
      <section v-if="data.teams.length">
        <SectionHeading>Teams</SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="t in data.teams" :key="t.slug" class="row flex items-center gap-2 px-2 py-1">
            <RowLink :to="`/teams/${t.slug}`" />
            <TeamLink :team="t" />
            <span class="ml-auto shrink-0 text-xs text-slate-500">{{ t.nickname }}</span>
          </li>
        </ul>
      </section>
      <section v-if="data.sailors.length">
        <SectionHeading>Sailors</SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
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
        </ul>
      </section>
      <section v-if="data.venues.length">
        <SectionHeading>Venues</SectionHeading>
        <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
          <li v-for="v in data.venues" :key="v.slug" class="row flex items-baseline justify-between gap-2 px-2 py-1">
            <RowLink :to="`/venue/${v.slug}`" />
            <NuxtLink :to="`/venue/${v.slug}`" class="truncate font-medium">{{ v.name }}</NuxtLink>
            <span v-if="v.city" class="shrink-0 text-xs text-slate-500">{{ v.city }}</span>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>
