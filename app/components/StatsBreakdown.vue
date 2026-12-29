<script setup lang="ts">
import type { SailorStatsGroup } from '~~/shared/types/api'
import type { StatDimension } from '~~/shared/utils/sailorStats'
import { recordText } from '~~/shared/utils/teamRacing'

/**
 * How a sailor did in each season, in each wind, with each partner and so on. A click on a row narrows the page
 * down to those races, and another click undoes it. Long ones start cut short.
 */
const props = defineProps<{
  dimension: StatDimension
  groups: SailorStatsGroup[]
  /** Team racing has records where the others have places. */
  team: boolean
  /** The number for everything on the page, marked in each row. */
  average?: number
  /** More to say after a name, by its key. */
  notes?: Record<string, string>
}>()

const route = useRoute()
const router = useRouter()
const picked = computed(() => route.query[props.dimension])
const toggle = (key: string) => router.resolve({ query: { ...route.query, [props.dimension]: picked.value === key ? undefined : key } }).fullPath

const SHORT = 8
const all = ref(false)
/** Seasons are read newest first in a table. */
const ordered = computed(() => (props.dimension === 'season' ? props.groups.toReversed() : props.groups))
const shown = computed(() => (all.value || ordered.value.length <= SHORT + 2 ? ordered.value : ordered.value.filter((g, i) => i < SHORT || g.key === picked.value)))
const rows = computed(() =>
  shown.value.map((g) => {
    const { name, note } = statGroupName(props.dimension, g)
    return { ...g, name, note: note ?? props.notes?.[g.key], few: g.races < FEW_RACES }
  }),
)
</script>

<template>
  <section>
    <SectionHeading>{{ statHeadings[dimension] }}<span v-if="groups.length > SHORT" class="font-normal normal-case">{{ groups.length }}</span></SectionHeading>
    <div class="overflow-hidden rounded border border-slate-200 bg-surface">
      <table class="w-full table-fixed text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left"><span class="sr-only">{{ statHeadings[dimension] }}</span></th>
            <th scope="col" class="w-14 py-1 pr-2 text-right">Races</th>
            <th scope="col" class="px-2 py-1 text-right" :class="team ? 'w-19' : 'w-18'"><template v-if="team">Record</template><Hint v-else text="Average place, and boats in the race">Avg</Hint></th>
            <template v-if="!team">
              <th scope="col" class="hidden w-13 px-2 py-1 text-right whitespace-nowrap sm:table-cell">Win %</th>
              <th scope="col" class="hidden w-14 px-2 py-1 text-right whitespace-nowrap sm:table-cell"><Hint text="In the top three">Top 3</Hint></th>
            </template>
            <th scope="col" class="py-1 pl-2 text-left whitespace-nowrap" :class="team ? 'w-[17%] sm:w-[24%]' : 'w-[17%]'"><Hint :text="team ? 'The share of races won' : 'The share of the other boats they beat'">{{ team ? 'Win %' : 'Boats beaten' }}</Hint></th>
            <th scope="col" class="w-12 py-1 pr-2 text-right"><span class="sr-only">Percent</span></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="g in rows" :key="g.key" class="row" :class="{ 'bg-navy-50': picked === g.key }">
            <td class="px-2 py-1">
              <NuxtLink :to="toggle(g.key)" replace class="row-link" :aria-label="picked === g.key ? 'Show all again' : `Only ${g.name}`" :aria-current="picked === g.key ? 'true' : undefined" />
              <span class="text-navy-700" :class="{ 'font-semibold': picked === g.key }">{{ g.name }}</span
              ><template v-if="g.note">{{ ' ' }}<span class="text-xs whitespace-nowrap text-slate-500">{{ g.note }}</span></template>
            </td>
            <td class="px-2 py-1 text-right text-slate-600 tabular-nums">{{ g.races }}</td>
            <td class="px-2 py-1 text-right whitespace-nowrap tabular-nums" :class="g.few ? 'text-slate-500' : 'font-medium'">
              <template v-if="g.record">{{ recordText(g.record) }}</template>
              <template v-else>{{ g.place!.toFixed(1) }}<span class="font-normal text-slate-400">/{{ Math.round(g.fleet!) }}</span></template>
            </td>
            <template v-if="!team">
              <td class="hidden px-2 py-1 text-right text-slate-600 tabular-nums sm:table-cell">{{ finePercent(g.firsts, g.races) }}</td>
              <td class="hidden px-2 py-1 text-right text-slate-600 tabular-nums sm:table-cell">{{ percent(g.topThree / g.races) }}</td>
            </template>
            <td class="py-1 pl-2"><ShareRange :share="g.share" :low="g.low" :high="g.high" :average="average" :few="g.few" /></td>
            <td class="py-1 pr-2 text-right tabular-nums" :class="g.few ? 'text-slate-500' : team ? 'font-medium' : 'text-slate-600'">{{ percent(g.share) }}</td>
          </tr>
        </tbody>
      </table>
      <button v-if="shown.length < groups.length" type="button" class="btn-link w-full border-t border-slate-100 px-2 py-1 text-left" @click="all = true">
        Show all {{ groups.length }}
      </button>
    </div>
    <slot />
  </section>
</template>
