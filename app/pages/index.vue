<script setup lang="ts">
import type { HomeFeed } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'

const me = useMe()
const { data, refresh } = await useFetch('/api/regattas/recent')
const { data: seasons } = await useFetch('/api/seasons')
// The signed-in part: the user's own regattas, people they follow, and regattas they score.
const { data: feed } = await useFetch<HomeFeed>('/api/me/home', {
  key: () => `home-feed-${me.value.user?.id ?? 'anon'}`,
  immediate: !!me.value.user,
  watch: [() => me.value.user?.id],
})
useLiveRefresh(refresh, () => !!data.value?.weeks.some((w) => w.regattas.some((r) => r.status === 'in_progress')))
useSeoMeta({ title: 'Regattas' })

const n = (v: number) => v.toLocaleString('en-US')
const signedIn = computed(() => !!me.value.user && !!feed.value)
</script>

<template>
  <div v-if="data" class="space-y-5">
    <div>
      <div class="flex flex-wrap items-baseline justify-between gap-2">
        <h1 class="text-xl font-bold tracking-tight">Regattas</h1>
        <div v-if="data.season" class="flex items-center gap-3 text-[13px]">
          <NuxtLink :to="`/${data.season.slug}`">All {{ data.season.name }} regattas</NuxtLink>
          <SeasonPicker v-if="seasons?.length" :seasons="seasons" :current="data.season.slug" />
        </div>
      </div>
      <p class="mt-1 max-w-3xl text-[13px] text-slate-600">
        Scores and results for college sailing (ICSA) fleet racing: {{ n(data.totals.regattas) }} regattas,
        {{ n(data.totals.teams) }} teams and {{ n(data.totals.sailors) }} sailors<template v-if="data.totals.since">
          since {{ data.totals.since }}</template
        >. Find a regatta, team, sailor or venue, or search for a town to see the sailing conditions around it.
        <template v-if="!me.user">
          <NuxtLink to="/register">Register</NuxtLink> to follow sailors and see their latest regattas here.
        </template>
      </p>
    </div>

    <div class="grid items-start gap-x-6 gap-y-5" :class="{ 'lg:grid-cols-[minmax(0,1fr)_22rem]': signedIn }">
      <!-- Personal first on small screens, beside the schedule on large ones. -->
      <aside v-if="signedIn && feed" class="min-w-0 space-y-4 lg:order-2" aria-label="For you">
        <section v-if="feed.results.length">
          <SectionHeading>
            Your recent regattas
            <NuxtLink :to="`/profile/${me.profileSlug}`" class="ml-auto font-medium normal-case">All</NuxtLink>
          </SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li
              v-for="r in feed.results"
              :key="`${r.regatta.season}/${r.regatta.slug}/${r.division}/${r.role}`"
              class="row flex items-center gap-2 px-2 py-1"
            >
              <RowLink :to="`/${r.regatta.season}/${r.regatta.slug}`" />
              <span class="min-w-0 flex-1">
                <NuxtLink :to="`/${r.regatta.season}/${r.regatta.slug}`" class="block truncate font-medium">{{ r.regatta.name }}</NuxtLink>
                <span class="text-xs text-slate-500">
                  {{ dateRange(r.regatta.startDate, r.regatta.startDate, true) }} · {{ r.division }} {{ r.role }}
                </span>
              </span>
              <Placement :position="r.overallPosition" :of="r.regatta.entryCount" />
            </li>
          </ul>
        </section>

        <section>
          <SectionHeading>
            People you follow
            <span v-if="feed.followingCount" class="font-normal normal-case">· {{ feed.followingCount }}</span>
          </SectionHeading>
          <ul v-if="feed.following.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li
              v-for="f in feed.following"
              :key="`${f.person.slug}/${f.regatta.season}/${f.regatta.slug}`"
              class="row flex items-center gap-2 px-2 py-1"
            >
              <RowLink :to="`/${f.regatta.season}/${f.regatta.slug}`" />
              <TeamBurgee :slug="f.team.slug" size="xs" />
              <span class="min-w-0 flex-1">
                <span class="block truncate">
                  <NuxtLink :to="`/profile/${f.person.slug}`" class="font-medium">{{ f.person.name }}</NuxtLink>
                  <span class="text-slate-500"> at </span>
                  <NuxtLink :to="`/${f.regatta.season}/${f.regatta.slug}`">{{ f.regatta.name }}</NuxtLink>
                </span>
                <span class="text-xs text-slate-500">{{ dateRange(f.regatta.startDate, f.regatta.endDate, true) }} · {{ f.team.schoolName }}</span>
              </span>
              <Placement :position="f.position" :of="f.regatta.entryCount" />
            </li>
          </ul>
          <p v-else class="text-[13px] text-slate-500">
            <template v-if="feed.followingCount">The people you follow haven't sailed a regatta yet.</template>
            <template v-else>
              Follow sailors from their profiles (find them with the search or on a team's roster) and their latest regattas
              show up here.
            </template>
          </p>
        </section>

        <section v-if="feed.scoring.length">
          <SectionHeading>
            Regattas you score
            <NuxtLink to="/profile" class="ml-auto font-medium normal-case">All</NuxtLink>
          </SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li v-for="r in feed.scoring" :key="r.id" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/${r.season}/${r.slug}`" />
              <span class="min-w-0 flex-1">
                <NuxtLink :to="`/${r.season}/${r.slug}`" class="block truncate font-medium">{{ r.name }}</NuxtLink>
                <span class="text-xs text-slate-500">{{ dateRange(r.startDate, r.endDate, true) }}</span>
              </span>
              <StatusLabel :status="r.status" class="text-xs" />
            </li>
          </ul>
        </section>

        <p v-if="!me.sailor && !me.claim" class="text-[13px] text-slate-500">
          Sail in college regattas? Find yourself with the search and link your sailing record from your sailor profile.
        </p>
      </aside>

      <div class="min-w-0 space-y-5 lg:order-1">
        <section v-for="week in data.weeks" :key="week.saturday">
          <h2 class="mb-1.5 flex items-baseline gap-2">
            <span class="text-base font-semibold text-slate-900">{{ week.label }}</span>
            <span class="text-[13px] text-slate-500">{{ dateRange(week.saturday, week.sunday, week.withYear) }}</span>
          </h2>
          <RegattaTable v-if="week.regattas.length" :regattas="week.regattas" show-status comfortable />
          <p v-else class="text-[13px] text-slate-500">No regattas scheduled.</p>
        </section>
      </div>
    </div>
  </div>
</template>
