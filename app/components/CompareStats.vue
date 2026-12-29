<script setup lang="ts">
import type { ComparedSailor, SailorStatsTally } from '~~/shared/types/api'
import { STAT_DIMENSIONS, type RacingKind } from '~~/shared/utils/sailorStats'
import { recordText } from '~~/shared/utils/teamRacing'

/** Two sailors' stats next to each other, in each kind of racing either has done. */
const props = defineProps<{ a: ComparedSailor; b: ComparedSailor; names: { a: string; b: string } }>()
const SIDES = ['a', 'b'] as const
type Tally = SailorStatsTally | null | undefined
interface Row {
  key: string
  label: string
  note?: string
  cells: { value: string; races?: number; few: boolean }[]
}

const cell = (t: Tally, value: (t: SailorStatsTally) => string, races = false) =>
  t ? { value: value(t), races: races ? t.races : undefined, few: t.races < FEW_RACES } : { value: '–', few: true }

const sections = computed(() => {
  const kinds = [...new Set(SIDES.flatMap((who) => props[who].stats.map((s) => s.kind)))]
  const order: RacingKind[] = ['fleet', 'singlehanded', 'team']
  return order.filter((k) => kinds.includes(k)).map((kind) => {
    const [a, b] = SIDES.map((who) => props[who].stats.find((s) => s.kind === kind))
    const both = (of: (t: SailorStatsTally) => string) => [cell(a?.total, of), cell(b?.total, of)]
    const races: Row = { key: 'races', label: 'Races', cells: both((t) => t.races.toLocaleString('en-US')) }
    const share: Row = { key: 'share', label: kind === 'team' ? 'Races won' : 'Boats beaten', cells: both((t) => percent(t.share)) }
    // With only one of them in it there's nothing to compare, only that they've done it.
    if (!a || !b) return { kind, rows: [races, share], groups: [] }
    const rows: Row[] = [
      races,
      { key: 'regattas', label: 'Regattas', cells: both((t) => String(t.regattas)) },
      ...(kind === 'team'
        ? [{ key: 'record', label: 'Record', cells: both((t) => recordText(t.record!)) }]
        : [
            { key: 'place', label: 'Average place', cells: both((t) => `${t.place!.toFixed(1)} of ${t.fleet!.toFixed(1)}`) },
            { key: 'firsts', label: 'Races won', cells: both((t) => finePercent(t.firsts, t.races)) },
            { key: 'top', label: 'In the top three', cells: both((t) => finePercent(t.topThree, t.races)) },
            { key: 'early', label: 'Over early', cells: both((t) => finePercent(t.startPenalties, t.races)) },
          ]),
      // Last, because the kinds of race under it are about this one.
      share,
    ]
    // Seasons apart, each kind of race either has been in. One group would only repeat the total.
    const groups = STAT_DIMENSIONS.filter((d) => d !== 'season').flatMap((d) => {
      const [ga, gb] = [a.by[d] ?? [], b.by[d] ?? []]
      const keys = [...new Map([...ga, ...gb].map((g) => [g.key, g])).values()]
      if (keys.length < 2) return []
      const rank = (key: string) => Math.max(ga.findIndex((g) => g.key === key), gb.findIndex((g) => g.key === key))
      return keys
        .sort((x, y) => rank(x.key) - rank(y.key))
        .map((g): Row => {
          const { name, note } = statGroupName(d, g)
          return {
            key: `${d} ${g.key}`,
            label: d === 'wind' ? `${name} wind` : d === 'fleet' ? `${name} boats` : name,
            note,
            cells: [ga, gb].map((side) => cell(side.find((s) => s.key === g.key), (t) => percent(t.share), true)),
          }
        })
    })
    return { kind, rows, groups }
  })
})
</script>

<template>
  <section>
    <SectionHeading>Side by side</SectionHeading>
    <div class="overflow-hidden rounded border border-slate-200 bg-surface">
      <table class="w-full table-fixed text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
          <tr>
            <th scope="col" class="w-2/5 px-2 py-1"><span class="sr-only">What</span></th>
            <th v-for="who in SIDES" :key="who" scope="col" class="px-2 py-1 text-right">
              <span class="mr-1.5 inline-block size-2 rounded-full" :style="{ background: compareColors[who] }" />{{ names[who] }}
            </th>
          </tr>
        </thead>
        <tbody v-for="s in sections" :key="s.kind" class="divide-y divide-slate-100 border-t border-slate-200 first-of-type:border-t-0">
          <tr v-if="sections.length > 1">
            <th colspan="3" scope="colgroup" class="bg-slate-100/80 px-2 py-0.5 text-left text-[11px] font-semibold tracking-wide text-slate-500">{{ racingKinds[s.kind] }}</th>
          </tr>
          <tr v-for="r in s.rows" :key="r.key">
            <th scope="row" class="px-2 py-1 text-left font-normal text-slate-600">{{ r.label }}</th>
            <td v-for="(c, i) in r.cells" :key="i" class="px-2 py-1 text-right tabular-nums" :class="c.few ? 'text-slate-500' : 'font-medium'">{{ c.value }}</td>
          </tr>
          <tr v-for="r in s.groups" :key="r.key">
            <th scope="row" class="px-2 py-1 pl-5 text-left font-normal text-slate-600">
              {{ r.label }}<span v-if="r.note" class="text-xs text-slate-500 max-sm:hidden">{{ ` ${r.note}` }}</span>
            </th>
            <td v-for="(c, i) in r.cells" :key="i" class="px-2 py-1 text-right whitespace-nowrap tabular-nums" :class="c.few ? 'text-slate-500' : 'font-medium'">
              <span v-if="c.races" class="mr-1.5 text-xs font-normal text-slate-500">{{ racesText(c.races) }}</span>{{ c.value }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="mt-1 text-xs text-slate-500">
      The percentages are the share of the other boats they beat, or of team races won. Fainter ones rest on fewer than {{ FEW_RACES }} races. The wind is the day's, not the race's.
      They may have sailed against very different boats: the ratings allow for that, these numbers don't.
    </p>
  </section>
</template>
