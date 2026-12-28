<script setup lang="ts">
import type { DayForecast } from '~/services/weather'
import { dayLabel } from '~~/shared/utils/format'
import { SAILING_HOURS, weatherLabel } from '~~/shared/utils/wind'

/** Day-by-day forecast, with the wind over racing hours, and the regattas on each day. */
defineProps<{
  days: DayForecast[]
  /** Regattas by date, shown on their days. */
  events?: Record<string, { name: string; to: string }[]>
}>()

const hours = `${SAILING_HOURS.from}:00–${SAILING_HOURS.to}:00`
</script>

<template>
  <div class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
    <table class="text-[13px] leading-5">
      <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th scope="col" class="px-2 py-1 text-left">Day</th>
          <th scope="col" class="px-2 py-1 text-right"><Hint :text="`Wind from ${hours}, knots`">Wind kt</Hint></th>
          <th scope="col" class="px-2 py-1 text-right"><Hint :text="`Strongest gust from ${hours}, knots`">Gusts</Hint></th>
          <th scope="col" class="px-2 py-1 text-left"><Hint text="Where the wind blows from">From</Hint></th>
          <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Sky</th>
          <th scope="col" class="px-2 py-1 text-right">Temp °F</th>
          <th scope="col" class="hidden px-2 py-1 text-right sm:table-cell">Rain</th>
          <th v-if="events" scope="col" class="hidden px-2 py-1 text-left md:table-cell">Regattas</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-slate-100 tabular-nums">
        <tr v-for="d in days" :key="d.date" :class="{ 'bg-navy-50/60': events?.[d.date]?.length }">
          <td class="px-2 py-0.5">
            <span class="whitespace-nowrap">{{ dayLabel(d.date) }}</span>
            <!-- Narrow screens: the day's regattas under the date instead of in their own column. -->
            <span v-if="events?.[d.date]?.length" class="block text-xs md:hidden">
              <span v-for="(e, i) in events[d.date]" :key="e.to"
                ><template v-if="i">, </template><NuxtLink :to="e.to">{{ e.name }}</NuxtLink></span
              >
            </span>
          </td>
          <td class="px-2 py-0.5 text-right font-medium whitespace-nowrap">
            {{ d.wind ? (d.wind.min === d.wind.max ? d.wind.max : `${d.wind.min}–${d.wind.max}`) : '–' }}
          </td>
          <td class="px-2 py-0.5 text-right text-slate-600">{{ d.wind?.gust ?? '–' }}</td>
          <td class="px-2 py-0.5">{{ d.wind?.direction ?? '–' }}</td>
          <td class="hidden px-2 py-0.5 whitespace-nowrap text-slate-600 sm:table-cell">{{ weatherLabel(d.weatherCode) }}</td>
          <td class="px-2 py-0.5 text-right whitespace-nowrap text-slate-600">
            <template v-if="d.tempMin != null && d.tempMax != null">{{ Math.round(d.tempMin) }}–{{ Math.round(d.tempMax) }}</template>
          </td>
          <td class="hidden px-2 py-0.5 text-right text-slate-600 sm:table-cell">{{ d.rainChance != null ? `${d.rainChance}%` : '' }}</td>
          <td v-if="events" class="hidden px-2 py-0.5 md:table-cell">
            <span v-for="(e, i) in events[d.date] ?? []" :key="e.to" class="whitespace-nowrap"
              ><template v-if="i">, </template><NuxtLink :to="e.to">{{ e.name }}</NuxtLink></span
            >
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
