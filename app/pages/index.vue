<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'
import { useHomeFeed } from '~/services/profiles'
import { useRecentRegattas } from '~/services/regattas'
import { useSeasons } from '~/services/seasons'
import { currentConditions, placeRegion } from '~/services/weather'
import { windNowText } from '~/utils/conditions'

// The page fills the layout's hero slot itself, so it renders the layout rather than app.vue.
definePageMeta({ layout: false })

const me = useMe()
const { data, refresh } = await useRecentRegattas()
const { data: seasons } = await useSeasons()
// The signed-in part: the user's own regattas, people they follow, regattas they score, saved places.
const { data: feed } = await useHomeFeed(() => me.value.user?.id)
useLiveRefresh(refresh, () => !!data.value?.weeks.some((w) => w.regattas.some((r) => r.status === 'in_progress')))
useSeoMeta({
  title: '',
  description: 'The best way to view college sailing scores: live standings, full scores, sail rotations and sailor records for ICSA fleet racing.',
})

// Wind now at the user's saved places, from Open-Meteo in the browser after the page renders.
const placePoints = computed(() => (feed.value?.places ?? []).map((p) => `${p.latitude},${p.longitude}`).join(';'))
const { data: placeWind } = useAsyncData(
  () => `saved-place-wind-${placePoints.value}`,
  () => (feed.value?.places.length ? currentConditions(feed.value.places).catch(() => null) : Promise.resolve(null)),
  { server: false, lazy: true, watch: [placePoints] },
)

const signedIn = computed(() => !!me.value.user && !!feed.value)
</script>

<template>
  <NuxtLayout name="default">
    <template #hero>
      <HomeHero v-if="data" :totals="data.totals" :signed-in="!!me.user" />
    </template>
    <div v-if="data" class="space-y-5 pt-2">
      <div>
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="text-xl font-bold tracking-tight">Regattas</h2>
          <div v-if="data.season" class="flex items-center gap-3 text-[13px]">
            <NuxtLink :to="`/${data.season.slug}`">All {{ data.season.name }} regattas</NuxtLink>
            <SeasonPicker v-if="seasons?.length" :seasons="seasons" :current="data.season.slug" />
          </div>
        </div>
      </div>

      <div class="grid items-start gap-x-6 gap-y-5" :class="{ 'lg:grid-cols-[minmax(0,1fr)_22rem]': signedIn }">
        <!-- Personal first on small screens, beside the schedule on large ones. -->
        <aside v-if="signedIn && feed" class="min-w-0 space-y-4 lg:order-2" aria-label="For you">
          <section v-if="feed.results.length">
            <SectionHeading>
              Your recent regattas
              <NuxtLink :to="`/profile/${me.profileSlug}`" class="ml-auto font-medium normal-case">All</NuxtLink>
            </SectionHeading>
            <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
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
            <ul v-if="feed.following.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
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
            <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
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

          <section>
            <SectionHeading>
              Your places
              <NuxtLink v-if="feed.places.length" to="/profile" class="ml-auto font-medium normal-case">All</NuxtLink>
            </SectionHeading>
            <ul v-if="feed.places.length" class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
              <li v-for="(p, i) in feed.places" :key="p.id" class="row flex items-center gap-2 px-2 py-1">
                <RowLink :to="`/details/${p.id}`" />
                <span class="min-w-0 flex-1">
                  <NuxtLink :to="`/details/${p.id}`" class="block truncate font-medium">{{ p.name }}</NuxtLink>
                  <span class="block truncate text-xs text-slate-500">{{ placeRegion(p) }}</span>
                </span>
                <span class="text-right text-xs whitespace-nowrap text-slate-600 tabular-nums">{{ windNowText(placeWind?.[i]) }}</span>
              </li>
            </ul>
            <p v-else class="text-[13px] text-slate-500">
              <NuxtLink to="/search">Search</NuxtLink> for a town and choose “Save place” to see its wind here.
            </p>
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
  </NuxtLayout>
</template>
