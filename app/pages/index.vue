<script setup lang="ts">
import { dateRange } from '~~/shared/utils/format'
import { startHint } from '~~/shared/utils/nextUp'
import { keptHighlights, useHomeFeed } from '~/services/profiles'
import { useRecentRegattas } from '~/services/regattas'
import { useSeasons } from '~/services/seasons'

// The page fills the layout's hero slot itself, so it renders the layout rather than app.vue.
definePageMeta({ layout: false })

const me = useMe()
const { data, refresh } = await useRecentRegattas()
const { data: seasons } = await useSeasons()
// The signed-in part: what's next for them, people they follow, regattas they score.
const { data: feed, refresh: refreshFeed } = await useHomeFeed(() => me.value.user?.id)
// Without an account that's the sailors followed in this browser, which the server can't put in the page: its
// layout goes by the `follows` variant until they've been looked up.
const { data: kept, failed: keptFailed, refresh: refreshKept } = await useForKept(keptHighlights)
makeRoomForFollows()
const refreshAll = () => Promise.all([refresh(), me.value.user ? refreshFeed() : refreshKept()])
useLiveRefresh(refreshAll, () => !!data.value?.weeks.some((w) => w.regattas.some((r) => r.status === 'in_progress')))
useSeoMeta({ title: '' })

/** Beside the schedule: who they follow and what they score. Someone with nothing here at all is told about following. */
const beside = computed(() => {
  if (!me.value.user || !feed.value) return null
  const { following, scoring, next } = feed.value
  const other = scoring.length || next.practices.length || next.regattas.length || next.latest || startHint(me.value, next.startedAs)
  const follows = following.length > 0 || me.value.following.length > 0 || !other
  return follows || scoring.length ? { follows, scoring } : null
})

// How tall the list came out, so that the next visit leaves that much room while it loads.
const { rememberHeight } = useKeptFollows()
const keptList = ref<HTMLElement>()
watch(kept, () => kept.value && keptList.value && rememberHeight(keptList.value.offsetHeight), { flush: 'post' })
onMounted(() => kept.value && keptList.value && rememberHeight(keptList.value.offsetHeight))
</script>

<template>
  <NuxtLayout name="default">
    <template #hero>
      <HomeHero v-if="data" :totals="data.totals" :signed-in="!!me.user" />
    </template>
    <div v-if="data" class="space-y-5 pt-2">
      <WhatsNext v-if="me.user && feed" :next="feed.next" @answered="refreshFeed()" />
      <div>
        <div class="flex flex-wrap items-baseline justify-between gap-2">
          <h2 class="text-xl font-bold tracking-tight">Regattas</h2>
          <div v-if="data.season" class="flex items-center gap-3 text-[13px]">
            <NuxtLink :to="`/${data.season.slug}`">All {{ data.season.name }} regattas</NuxtLink>
            <SeasonPicker v-if="seasons?.length" :seasons="seasons" :current="data.season.slug" />
          </div>
        </div>
      </div>

      <div
        class="grid items-start gap-x-6 gap-y-5"
        :class="beside ? 'lg:grid-cols-[minmax(0,1fr)_22rem]' : !me.user && 'follows:lg:grid-cols-[minmax(0,1fr)_22rem]'"
      >
        <!-- Personal first on small screens, beside the schedule on large ones. -->
        <aside v-if="beside" class="min-w-0 space-y-4 lg:order-2" aria-label="For you">
          <FollowedHighlights v-if="beside.follows" :entries="feed!.following" />

          <section v-if="beside.scoring.length">
            <SectionHeading>
              Regattas you score
              <NuxtLink to="/profile" class="ml-auto font-medium normal-case">All</NuxtLink>
            </SectionHeading>
            <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
              <li v-for="r in beside.scoring" :key="r.id" class="row flex items-center gap-2 px-2 py-1">
                <RowLink :to="`/${r.season}/${r.slug}`" />
                <span class="min-w-0 flex-1">
                  <NuxtLink :to="`/${r.season}/${r.slug}`" class="block truncate font-medium">{{ r.name }}</NuxtLink>
                  <span class="text-xs text-slate-500">{{ dateRange(r.startDate, r.endDate, true) }}</span>
                </span>
                <StatusLabel :status="r.status" class="text-xs" />
              </li>
            </ul>
          </section>
        </aside>
        <aside v-else-if="!me.user" class="hidden min-w-0 follows:block lg:order-2" aria-label="For you">
          <div ref="keptList" :style="kept ? undefined : { minHeight: 'var(--follows-height, 5rem)' }">
            <FollowedHighlights :entries="kept && kept.following" :failed="keptFailed" @retry="refreshKept" />
          </div>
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
