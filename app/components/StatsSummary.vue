<script setup lang="ts">
import type { SailorStats } from '~~/shared/types/api'
import { recordText } from '~~/shared/utils/teamRacing'

/** The numbers for all the races a stats page is about, how many races they rest on, and what they leave out. */
const props = defineProps<{ stats: SailorStats }>()
const total = computed(() => props.stats.total!)

const tiles = computed((): { label: string; value: string; note: string; title?: string }[] => {
  const t = total.value
  const races = { label: 'Races', value: t.races.toLocaleString('en-US'), note: `at ${regattasText(t.regattas)}` }
  const likely = `likely ${percent(t.low)} to ${percent(t.high)}`
  if (t.record) return [races, { label: 'Won', value: percent(t.share), note: likely }, { label: 'Record', value: recordText(t.record), note: t.record.ties ? 'won, lost and tied' : 'won and lost' }]
  const of = (n: number) => `${n} of ${racesText(t.races)}`
  return [
    races,
    { label: 'Boats beaten', value: percent(t.share), note: likely },
    { label: 'Average place', value: t.place!.toFixed(1), note: `of ${t.fleet!.toFixed(1)} boats` },
    { label: 'Won', value: finePercent(t.firsts, t.races), note: of(t.firsts) },
    { label: 'In the top three', value: finePercent(t.topThree, t.races), note: of(t.topThree) },
    { label: 'Over early', value: finePercent(t.startPenalties, t.races), note: of(t.startPenalties), title: 'Starting penalties: OCS, UFD and BFD' },
  ]
})
const codes = (list: SailorStats['penalties']) => list.map((c) => `${c.races} ${c.code}`).join(', ')
</script>

<template>
  <section>
    <dl class="grid overflow-hidden rounded border border-slate-200 bg-surface" :class="total.record ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'">
      <div v-for="t in tiles" :key="t.label" class="-mr-px -mb-px border-r border-b border-slate-200 px-2.5 py-1.5">
        <dt class="text-xs text-slate-500"><Hint v-if="t.title" :text="t.title">{{ t.label }}</Hint><template v-else>{{ t.label }}</template></dt>
        <dd class="text-lg leading-6 font-semibold tabular-nums">{{ t.value }}</dd>
        <dd class="text-xs text-slate-500 tabular-nums">{{ t.note }}</dd>
      </div>
    </dl>
    <p class="mt-1.5 text-[13px] text-slate-600">
      <template v-if="total.races < FEW_RACES">{{ total.races === 1 ? "That's one race" : `That's only ${racesText(total.races)}` }}, so luck has a lot to do with these numbers. </template>
      <template v-if="stats.kind === 'team'">Whether their team won the races they sailed. Sail-offs aren't counted.</template>
      <template v-else>
        Boats beaten is the share of the other boats that finished behind them, so it's fair to compare big fleets with small ones. It doesn't know how good those boats were:
        the ratings do.
      </template>
      “Likely” is where the true number is, 80% of the time.
    </p>
    <p v-if="stats.penalties.length || stats.leftOut.length" class="text-[13px] text-slate-600">
      <template v-if="stats.penalties.length">Penalties and races not finished, which beat nobody: {{ codes(stats.penalties) }}. </template>
      <template v-if="stats.leftOut.length">Not counted, because they didn't start or were given redress: {{ codes(stats.leftOut) }}.</template>
    </p>
  </section>
</template>
