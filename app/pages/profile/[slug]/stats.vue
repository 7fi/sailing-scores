<script setup lang="ts">
import type { SailorStats } from '~~/shared/types/api'
import { statsPreview } from '~~/shared/utils/linkPreview'
import { STAT_DIMENSIONS, type StatDimension } from '~~/shared/utils/sailorStats'
import { ordinal } from '~~/shared/utils/format'
import { useSailorStats } from '~/services/profiles'
import { useSailorRankings } from '~/services/rankings'

/** How a sailor finishes: over a career, or in any part of it picked with the menus and tables (?season=f25&wind=heavy). */
const route = useRoute()
const query = computed(() => Object.fromEntries(['racing', ...STAT_DIMENSIONS].map((k) => [k, route.query[k]])))
const slug = () => String(route.params.slug)
const [{ data, error }, { data: rankings }] = await Promise.all([useSailorStats(slug, query), useSailorRankings(slug)])
if (error.value) throw createError({ statusCode: error.value.statusCode ?? 404, statusMessage: 'Profile not found', fatal: true })
// As for the profile itself: an account's address, or that of a merged sailor.
if (data.value && 'redirect' in data.value) await navigateTo({ path: `/profile/${data.value.redirect}/stats`, query: route.query }, { replace: true, redirectCode: 302 })
const stats = computed(() => (data.value && 'sailor' in data.value ? (data.value as SailorStats) : null))
useSeoMeta({ title: () => (stats.value ? `Stats · ${stats.value.sailor.name}` : 'Stats') })
useLinkPreview(() => stats.value && statsPreview(stats.value))

const team = computed(() => stats.value?.kind === 'team')
/** The wind is a model's and a whole day's, which takes some explaining. */
const advanced = useAdvancedMode()
/** The short tables first, so that two next to each other are about as long. */
const TABLES: StatDimension[] = ['role', 'division', 'wind', 'fleet', 'season', 'venue', 'partner', 'opponent']
/** What there's more than one of: a sailor who has only been in A division has nothing to compare there. */
const breakdowns = computed(() =>
  TABLES.filter((d) => d !== 'wind' || advanced.value).flatMap((dimension) => {
    const groups = stats.value?.by[dimension] ?? []
    return groups.length > 1 || (groups.length && stats.value!.filters[dimension]) ? [{ dimension, groups }] : []
  }),
)
/** Partners they're ranked with as a pair have that rank by their name. */
const pairRanks = computed(() => Object.fromEntries((rankings.value?.pairs ?? []).map((p) => [p.partner.slug, `${ordinal(p.position)} as a pair`])))
</script>

<template>
  <div v-if="stats">
    <SailorHeader :person="stats.sailor" sails />
    <p v-if="!stats.kinds.length" class="text-[13px] text-slate-500">No races with results yet.</p>
    <template v-else>
      <StatsKinds v-if="stats.kinds.length > 1" :stats="stats" />
      <div class="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <p v-if="stats.kinds.length === 1" class="text-[13px] font-medium text-slate-700">{{ racingKinds[stats.kind] }}</p>
        <StatsFilters :stats="stats" />
      </div>
      <p v-if="!stats.total" class="text-[13px] text-slate-600">
        No races match all of that.
        <NuxtLink :to="{ query: { racing: route.query.racing } }" replace>Show all of them</NuxtLink>
      </p>
      <StatsSummary v-else :stats="stats" />

      <div v-if="stats.total" class="mt-4 grid items-start gap-x-6 gap-y-4 lg:grid-cols-2">
        <!-- Two columns of their own, so that a short one leaves no gap under it. -->
        <div class="min-w-0 space-y-4">
          <section v-if="stats.finishes">
            <SectionHeading>Where they finish</SectionHeading>
            <div class="rounded border border-slate-200 bg-surface pt-1.5 pr-1 pb-1">
              <StatsFinishes :finishes="stats.finishes" />
            </div>
          </section>
          <StatsHighlights :highlights="stats.highlights" :team="team" />
        </div>
        <StatsRivals :slug="stats.sailor.slug" :rivals="stats.rivals" :kind="stats.kind" />
      </div>
      <div v-if="breakdowns.length" class="mt-4 grid items-start gap-x-6 gap-y-4 lg:grid-cols-2">
        <StatsBreakdown
          v-for="b in breakdowns"
          :key="b.dimension"
          :dimension="b.dimension"
          :groups="b.groups"
          :team="team"
          :notes="b.dimension === 'partner' ? pairRanks : undefined"
        >
          <p v-if="b.dimension === 'wind'" class="mt-1 text-xs text-slate-500">
            The day's wind, not the race's: the average from 10:00 to 16:00 at the venue, over the regatta's days. It's from a weather model, which has less wind than a gusty
            course feels like.
            <template v-if="stats.total && stats.windKnown < stats.total.races">Known for {{ stats.windKnown }} of {{ racesText(stats.total.races) }}. </template>
            <OpenMeteoCredit />
          </p>
        </StatsBreakdown>
      </div>
    </template>
  </div>
</template>
