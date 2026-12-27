<script setup lang="ts">
import type { SailorResult, SailorRole } from '~~/shared/types/api'
import { dateRange, ordinal } from '~~/shared/utils/format'
import { likelyWords, RACES_TO_BE_RANKED, rankingPath, ratingText, signed } from '~~/shared/utils/rankings'
import { useSailorRankings } from '~/services/rankings'

/**
 * A sailor's rankings and every regatta they've sailed, together: where they stand, how that has changed and
 * which regattas changed it, and under that the regattas themselves. Pointing at a row marks it on the
 * chart, and a click on the chart opens the row.
 */
const props = defineProps<{ slug: string; name: string; results: SailorResult[] }>()
const { data } = await useSailorRankings(() => props.slug)

const route = useRoute()
const roles = computed(() => data.value?.roles ?? [])
const role = computed(() => roles.value.find((r) => r.list === `${route.query.role}s`) ?? roles.value[0])
const roleChoices = computed(() =>
  roles.value.map((r, i) => {
    const name = r.list === 'skippers' ? 'skipper' : 'crew'
    return { label: name === 'skipper' ? 'Skipper' : 'Crew', query: { role: i ? name : undefined }, picked: r === role.value }
  }),
)
const show = computed(() => (route.query.chart === 'rating' ? 'rating' : 'rank'))
const chartChoices = computed(() => [
  { label: 'Rank', query: { chart: undefined }, picked: show.value === 'rank' },
  { label: 'Rating', query: { chart: 'rating' }, picked: show.value === 'rating' },
])
/** Someone who never had enough races for a rank only has a rating to draw. */
const hasRank = computed(() => role.value?.history.some((h) => h.position != null))

const parts = computed(() => {
  const r = role.value
  if (!r?.now) return []
  return [
    ...(r.list === 'skippers' ? [{ label: 'Average ranked skipper', value: '1500' }] : []),
    { label: 'Own sailing', value: signed(r.now.parts.own) },
    ...(r.now.parts.skippers == null ? [] : [{ label: 'Usual skippers', value: signed(r.now.parts.skippers) }]),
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
            <span v-if="role.women"
              ><NuxtLink :to="rankingPath(`women-${role.list}`)">{{ ordinal(role.women.position) }}</NuxtLink> of {{ role.women.of }} women's</span
            >
            <span>Rating {{ ratingText(role.now.rating, role.list) }} ±{{ Math.round(role.now.margin) }}</span>
          </p>
          <p v-else-if="role.now">
            {{ role.now.races }} of the {{ RACES_TO_BE_RANKED }} races in 12 months it takes to be ranked. Rating so far:
            {{ ratingText(role.now.rating, role.list) }} ±{{ Math.round(role.now.margin) }}
          </p>
          <p v-else>
            Not in the rankings now.
            <template v-if="lastRanked(role)">Last ranked {{ ordinal(lastRanked(role)!.position!) }}, {{ dateRange(lastRanked(role)!.day, lastRanked(role)!.day, true) }}.</template>
          </p>
          <dl v-if="role.now" class="flex flex-wrap gap-x-3 text-xs text-slate-500" aria-label="What the rating is made of">
            <div v-for="p in parts" :key="p.label" class="flex gap-1">
              <dt>{{ p.label }}</dt>
              <dd class="text-slate-700">{{ p.value }}</dd>
            </div>
            <div class="flex gap-1">
              <dt><TeamLink :team="role.now.team" plain size="xs" /></dt>
              <dd class="text-slate-700">{{ signed(role.now.parts.team) }}</dd>
            </div>
          </dl>
        </div>
        <div class="flex gap-2">
          <ToggleLinks v-if="roles.length > 1" label="Skipper or crew" :choices="roleChoices" />
          <ToggleLinks v-if="hasRank" label="What the chart shows" :choices="chartChoices" />
        </div>
      </div>
      <SailorRatingChart class="mt-1" :role="role" :days="data!.days" :show="hasRank ? show : 'rating'" :pointed="pointed" @pick="table?.open($event)" />
    </div>
    <SailorResultsTable ref="table" :slug="slug" :name="name" :results="results" :roles="roles" @point="pointed = $event" />
  </section>
</template>
