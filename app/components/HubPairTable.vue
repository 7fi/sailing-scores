<script setup lang="ts">
import type { HubPair, HubPairSailor } from '~~/shared/types/hub'
import { dateRange } from '~~/shared/utils/format'
import type { Column } from '~/types/table'

/**
 * Skippers and crews with how they do together and apart. Next to one sailor (`of`), only the other one of each
 * pair is named. A name leads to that sailor's partners, or to the profile of someone who's no longer on the team. On phones what each does with others goes, and ranks and practices move under the names.
 */
const props = defineProps<{ pairs: HubPair[]; of?: 'skipper' | 'crew' }>()
const partner = computed(() => (props.of === 'skipper' ? 'crew' : 'skipper'))
const named = (p: HubPair): HubPairSailor[] => (props.of ? [p[partner.value]] : [p.skipper, p.crew])

const others = (key: 'skipperOthers' | 'crewOthers', label: string): Column<HubPair> => ({
  key, label, sort: (p) => p[key]?.share ?? null, firstDir: 'desc', align: 'right', class: 'hidden md:table-cell',
})
const columns = computed((): Column<HubPair>[] => [
  { key: 'names', label: props.of ? partner.value : 'Skipper / crew', sort: (p) => named(p).map((s) => s.name).join(' ') },
  { key: 'expected', label: 'Expected', shortLabel: 'Exp.', sort: (p) => p.expected, firstDir: 'desc', align: 'right', class: 'w-px' },
  { key: 'races', label: 'Races', sort: (p) => p.races, firstDir: 'desc', align: 'right', class: 'w-px' },
  { key: 'share', label: 'Beat', sort: (p) => p.share, firstDir: 'desc', align: 'right', class: 'w-px' },
  others('skipperOthers', 'Skipper with others'),
  others('crewOthers', 'Crew with others'),
  { key: 'effect', label: 'Together', shortLabel: '+/−', sort: (p) => p.effect, firstDir: 'desc', class: 'sm:w-44' },
  { key: 'position', label: 'Pair rank', sort: (p) => p.position, align: 'right', class: 'hidden sm:table-cell w-px' },
  { key: 'practices', label: 'Practices', sort: (p) => p.practices, firstDir: 'desc', align: 'right', class: 'hidden sm:table-cell w-px' },
])

const signed = (share: number) => {
  const boats = Math.round(share * 1000) / 10
  return boats === 0 ? '0' : `${boats > 0 ? '+' : '−'}${Math.abs(boats).toFixed(1)}`
}
/** The scale of the bars: this many boats in 100 better or worse at the ends. */
const SCALE = 0.06
const at = (effect: number) => Math.min(1, Math.max(0, 0.5 + effect / SCALE / 2))
const verdict = (p: HubPair) => (p.low > 0 ? 'Better together' : p.high < 0 ? 'Worse together' : 'No clear difference')
const day = (d: string) => dateRange(d, d, true)
const underName = (p: HubPair) =>
  [p.position && `Ranked ${p.position}`, p.practices && `${p.practices} ${p.practices === 1 ? 'practice' : 'practices'}`].filter(Boolean).join(', ')
</script>

<template>
  <DataTable :columns="columns" :rows="pairs" :row-key="(p) => `${p.skipper.slug}/${p.crew.slug}`">
    <template #cell-names="{ row }">
      <template v-for="(s, i) in named(row)" :key="s.slug"
        ><span v-if="i" class="text-slate-400"> / </span><NuxtLink :to="s.onTeam ? { query: { sailor: s.slug } } : `/profile/${s.slug}`" class="font-medium" :title="s.onTeam ? `${s.name}'s partners` : undefined">{{ s.name }}</NuxtLink></template
      >
      <span v-if="underName(row)" class="block text-xs text-slate-500 sm:hidden">{{ underName(row) }}</span>
    </template>
    <template #cell-expected="{ row }">
      <span class="whitespace-nowrap tabular-nums"><span class="font-semibold">{{ percent(row.expected) }}</span><span class="text-xs text-slate-500"> ±{{ Math.round(row.expectedMargin * 100) }}</span></span>
    </template>
    <template #cell-races="{ row }"
      ><span class="tabular-nums" :title="row.races ? `At ${regattasText(row.regattas)}` : undefined">{{ row.races || '–' }}</span></template
    >
    <template #cell-share="{ row }">
      <span v-if="row.share != null" class="whitespace-nowrap tabular-nums" :class="{ 'text-slate-500': row.races < FEW_RACES }" :title="`Average place ${row.place!.toFixed(1)} of ${row.fleet!.toFixed(1)}`">{{ percent(row.share) }}</span>
      <template v-else>–</template>
    </template>
    <template v-for="key in ['skipperOthers', 'crewOthers'] as const" :key="key" #[`cell-${key}`]="{ row }">
      <span v-if="row[key]" class="whitespace-nowrap tabular-nums" :class="{ 'text-slate-500': row[key].races < FEW_RACES }"
        ><span class="mr-1.5 text-xs text-slate-500">{{ racesText(row[key].races) }}</span>{{ percent(row[key].share) }}</span
      >
      <template v-else>–</template>
    </template>
    <template #cell-effect="{ row }">
      <span class="flex items-center gap-2" :title="`${verdict(row)}: likely between ${signed(row.low)} and ${signed(row.high)}`">
        <ShareRange v-if="row.races" class="w-24 max-sm:hidden" title="" :share="at(row.effect)" :low="at(row.low)" :high="at(row.high)" :average="0.5" :few="row.races < FEW_RACES" />
        <span class="tabular-nums" :class="row.races && (row.low > 0 || row.high < 0) ? 'font-semibold' : 'text-slate-500'">{{ row.races ? signed(row.effect) : '–' }}</span>
      </span>
    </template>
    <template #cell-position="{ row }"><span class="tabular-nums">{{ row.position ?? '–' }}</span></template>
    <template #cell-practices="{ row }"><span class="tabular-nums" :title="row.lastPractice ? `Last on ${day(row.lastPractice)}` : undefined">{{ row.practices || '–' }}</span></template>
    <template #empty>No pairs yet.</template>
  </DataTable>
</template>
