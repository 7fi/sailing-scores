<script setup lang="ts">
import type { SailorRating } from '~~/shared/types/api'
import { listHeading, RACES_TO_BE_RANKED, ratingText } from '~~/shared/utils/rankings'
import { ordinal } from '~~/shared/utils/format'
import { useSailorRankings } from '~/services/rankings'

/** A sailor's rankings as skipper and crew, what each rating is made of, and the pairs they're in. */
const props = defineProps<{ slug: string }>()
const { data } = await useSailorRankings(() => props.slug)

/**
 * Each role they've been ranked in, or have raced in this year without enough races to be. A role's place on
 * the women's list comes after it.
 */
const roles = computed(() => {
  const { records = [], ratings = [] } = data.value ?? {}
  const inRole = [...new Set([...ratings.map((r) => r.list), ...records.map((r) => r.list.replace('women-', '') as 'skippers' | 'crews')])]
  const lists = inRole.flatMap((role) => [role, `women-${role}` as const]).filter((list) => [...records, ...ratings].some((r) => r.list === list))
  return lists.map((list) => ({ list, record: records.find((r) => r.list === list), rating: ratings.find((r) => r.list === list) }))
})

const signed = (n: number) => ratingText(n, 'crews')
const parts = (r: SailorRating) => [
  ...(r.list === 'skippers' ? [{ label: 'Average ranked skipper', value: '1500' }] : []),
  { label: 'Own sailing', value: signed(r.parts.own) },
  ...(r.parts.skippers == null ? [] : [{ label: 'Usual skippers', value: signed(r.parts.skippers) }]),
]
/** For those with too few races for a position. */
const soFar = (r: SailorRating) =>
  `${r.races} of the ${RACES_TO_BE_RANKED} races in 12 months it takes to be ranked. Rating so far: ${ratingText(r.rating, r.list)} ±${Math.round(r.margin)}.`
</script>

<template>
  <div v-if="roles.length" class="space-y-3">
    <template v-for="r in roles" :key="r.list">
      <RankingStanding v-if="r.record" :record="r.record" :days="data!.days">
        <dl v-if="r.rating?.position" class="flex flex-wrap gap-x-3 px-2 text-xs text-slate-500 tabular-nums">
          <div v-for="p in parts(r.rating)" :key="p.label" class="flex gap-1">
            <dt>{{ p.label }}</dt>
            <dd class="text-slate-700">{{ p.value }}</dd>
          </div>
          <div class="flex gap-1">
            <dt><TeamLink :team="r.rating.team" plain size="xs" /></dt>
            <dd class="text-slate-700">{{ signed(r.rating.parts.team) }}</dd>
          </div>
        </dl>
        <p v-else-if="r.rating" class="px-2 text-[13px] text-slate-600">{{ soFar(r.rating) }}</p>
      </RankingStanding>
      <section v-else-if="r.rating">
        <SectionHeading>{{ listHeading(r.list) }}</SectionHeading>
        <p class="text-[13px] text-slate-600">{{ soFar(r.rating) }}</p>
      </section>
    </template>
    <section v-if="data!.pairs.length">
      <SectionHeading><NuxtLink to="/rankings/pairs">Pairs</NuxtLink></SectionHeading>
      <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
        <li v-for="p in data!.pairs" :key="`${p.role}/${p.partner.slug}`" class="row flex items-center gap-2 px-2 py-1">
          <RowLink :to="`/profile/${p.partner.slug}`" />
          <span class="w-9 text-right font-semibold tabular-nums">{{ ordinal(p.position) }}</span>
          <NuxtLink :to="`/profile/${p.partner.slug}`" class="truncate">{{ p.partner.name }}</NuxtLink>
          <span class="ml-auto shrink-0 text-xs text-slate-500">{{ p.races }} races</span>
        </li>
      </ul>
    </section>
  </div>
</template>
