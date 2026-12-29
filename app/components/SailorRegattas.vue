<script setup lang="ts">
import type { SailorResult, SailorRole } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { likelyWords, listHeading, racesToBeRanked, rankingPath, ratingText, roleOf, signed } from '~~/shared/utils/rankings'
import { useRatingParts, useSailorRankings } from '~/services/rankings'

/**
 * A sailor's rankings and every regatta they've sailed, together: where they stand, how that has changed and
 * which regattas changed it, and under that the regattas themselves. Pointing at a row marks it on the
 * chart, and a click on the chart opens the row.
 */
const props = defineProps<{ slug: string; results: SailorResult[] }>()
const me = useMe()
const [{ data }, { data: allParts }] = await Promise.all([useSailorRankings(() => props.slug), useRatingParts(() => props.slug, me.value.isAdmin)])

const route = useRoute()
const roles = computed(() => data.value?.roles ?? [])
const role = computed(() => roles.value.find((r) => roleOf(r.list) === route.query.role) ?? roles.value[0])
const roleChoices = computed(() =>
  roles.value.map((r, i) => ({ label: listHeading(r.list), query: { role: i ? roleOf(r.list) : undefined }, picked: r === role.value })),
)
const show = computed(() => (route.query.chart === 'rating' ? 'rating' : 'rank'))
const chartChoices = computed(() => [
  { label: 'Rank', query: { chart: undefined }, picked: show.value === 'rank' },
  { label: 'Rating', query: { chart: 'rating' }, picked: show.value === 'rating' },
])
/** Someone who never had enough races for a rank only has a rating to draw. */
const hasRank = computed(() => role.value?.history.some((h) => h.position != null))

/** What the rating is made of. For site admins only: a minus in front of someone's own sailing or their team is no fun to read. */
const parts = computed(() => {
  const r = role.value
  const made = allParts.value.find((p) => p.list === r?.list)
  if (!r?.now || !made) return null
  return [
    ...(r.list === 'crews' ? [] : [{ label: r.list === 'skippers' ? 'Average ranked skipper' : 'Average of those ranked', value: '1500' }]),
    { label: 'Own sailing', value: signed(made.own) },
    ...(made.skippers == null ? [] : [{ label: 'Usual skippers', value: signed(made.skippers) }]),
    { label: r.now.team.schoolName, value: signed(made.team) },
  ]
})
const lastRanked = (r: SailorRole) => r.history.findLast((h) => h.position != null)

const table = ref<{ open: (regatta: string) => void }>()
const pointed = ref<string | null>(null)
</script>

<template>
  <section>
    <SectionHeading>{{ role ? 'Ranking and regattas' : 'Regattas sailed' }}</SectionHeading>
    <div v-if="role" class="mb-2 rounded border border-slate-200 bg-surface pt-1.5 pb-0.5">
      <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 px-2.5">
        <div class="min-w-0 text-[13px] text-slate-600 tabular-nums">
          <p v-if="role.now?.position" class="flex flex-wrap items-baseline gap-x-2.5">
            <span
              ><NuxtLink :to="rankingPath(role.list)" class="text-base font-semibold !text-slate-900">{{ ordinal(role.now.position) }}</NuxtLink> of {{ role.of }}
              {{ role.list }}</span
            >
            <RankChange v-if="data!.days.length > 1" :position="role.now.position" :previous="role.previous" :back="role.back" />
            <span>Likely {{ likelyWords({ best: role.now.best!, worst: role.now.worst! }) }}</span>
            <span>Rating {{ ratingText(role.now.rating, role.list) }} ±{{ Math.round(role.now.margin) }}</span>
          </p>
          <p v-else-if="role.now">
            {{ role.now.races }} of the {{ racesToBeRanked(role.list) }} {{ role.list === 'singlehanded' ? 'singlehanded ' : '' }}races in 12 months it takes to be ranked. Rating so far:
            {{ ratingText(role.now.rating, role.list) }} ±{{ Math.round(role.now.margin) }}
          </p>
          <p v-else>
            Not in the rankings now.
            <template v-if="lastRanked(role)">Last ranked {{ ordinal(lastRanked(role)!.position!) }}, {{ dateRange(lastRanked(role)!.day, lastRanked(role)!.day, true) }}.</template>
          </p>
          <div v-if="parts" class="flex flex-wrap gap-x-3 text-xs text-slate-500">
            <span>Only admins see this:</span>
            <dl class="contents" aria-label="What the rating is made of">
              <div v-for="p in parts" :key="p.label" class="flex gap-1">
                <dt>{{ p.label }}</dt>
                <dd class="text-slate-700">{{ p.value }}</dd>
              </div>
            </dl>
          </div>
        </div>
        <div class="flex gap-2">
          <ToggleLinks v-if="roles.length > 1" label="Place in the boat" :choices="roleChoices" />
          <ToggleLinks v-if="hasRank" label="What the chart shows" :choices="chartChoices" />
        </div>
      </div>
      <SailorRatingChart class="mt-1" :role="role" :days="data!.days" :show="hasRank ? show : 'rating'" :pointed="pointed" @pick="table?.open($event)" />
    </div>
    <SailorResultsTable ref="table" :results="results" :roles="roles" @point="pointed = $event" />
  </section>
</template>
