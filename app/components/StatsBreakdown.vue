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
</script>

<template>
  <section>
    <SectionHeading>{{ statHeadings[dimension] }}<span v-if="groups.length > SHORT" class="font-normal normal-case">{{ groups.length }}</span></SectionHeading>
    <div class="overflow-hidden rounded border border-slate-200 bg-surface">
      <table class="w-full table-fixed text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left"><span class="sr-only">{{ statHeadings[dimension] }}</span></th>
            <th scope="col" class="w-13 px-2 py-1 text-right">Races</th>
            <th scope="col" class="w-[24%] py-1 pl-2 text-left" ><Hint :text="team ? 'The share of races won' : 'The share of the other boats they beat'">{{ team ? 'Won' : 'Beat' }}</Hint></th>
            <th scope="col" class="w-11 py-1 pr-2 text-right"><span class="sr-only">Percent</span></th>
            <th scope="col" class="w-20 px-2 py-1 text-right" ><template v-if="team">Record</template><Hint v-else text="Average place, and boats in the race">Place</Hint></th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="g in shown" :key="g.key" class="row" :class="{ 'bg-navy-50': picked === g.key }">
            <td class="px-2 py-1">
              <NuxtLink :to="toggle(g.key)" replace class="row-link" :aria-label="picked === g.key ? 'Show all again' : `Only ${statGroupName(dimension, g).name}`" :aria-current="picked === g.key ? 'true' : undefined" />
              <span class="text-navy-700" :class="{ 'font-semibold': picked === g.key }">{{ statGroupName(dimension, g).name }}</span
              ><span v-if="statGroupName(dimension, g).note" class="text-xs text-slate-500">{{ ` ${statGroupName(dimension, g).note}` }}</span>
            </td>
            <td class="px-2 py-1 text-right text-slate-600 tabular-nums">{{ g.races }}</td>
            <td class="py-1 pl-2"><ShareRange :share="g.share" :low="g.low" :high="g.high" :average="average" :few="g.races < FEW_RACES" /></td>
            <td class="py-1 pr-2 text-right tabular-nums" :class="g.races < FEW_RACES ? 'text-slate-500' : 'font-medium'">{{ percent(g.share) }}</td>
            <td class="px-2 py-1 text-right whitespace-nowrap text-slate-600 tabular-nums">
              <template v-if="g.record">{{ recordText(g.record) }}</template>
              <template v-else>{{ g.place!.toFixed(1) }}<span class="text-slate-400">/{{ Math.round(g.fleet!) }}</span></template>
            </td>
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
