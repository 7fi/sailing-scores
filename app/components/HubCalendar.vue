<script setup lang="ts">
import type { HubEvent } from '~~/shared/types/hub'
import { monthGrid, timeLabel } from '~~/shared/utils/calendar'
import { dayLabel } from '~~/shared/utils/format'
import { isOff, standingLabel } from '~~/shared/utils/schedule'

/** A month of the team's events, in Monday–Sunday weeks so a weekend regatta sits together. */
const props = defineProps<{ month: string; events: HubEvent[]; today: string }>()
const { base } = useHub()

const weeks = computed(() =>
  monthGrid(props.month).map((week) =>
    week.map((day) => ({ day, events: props.events.filter((e) => e.startDate <= day && e.endDate >= day) })),
  ),
)
const hasRides = computed(() => props.events.some((e) => e.endDate >= props.today && e.ride && e.ride !== 'own'))
const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const note = (e: HubEvent) => e.standing && standingLabel(e.standing)
/** The start time, on the first day of the team's own events. */
const time = (e: HubEvent, day: string) => (!e.regatta && e.startTime && e.startDate === day ? timeLabel(e.startTime) : null)
</script>

<template>
  <div>
    <table class="w-full table-fixed border border-slate-200 bg-surface text-[13px] leading-5">
      <thead class="bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th v-for="d in days" :key="d" scope="col" class="border-b border-slate-200 px-1.5 py-1 text-left">{{ d }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="week in weeks" :key="week[0]!.day">
          <td
            v-for="{ day, events: list } in week"
            :key="day"
            class="h-20 border-t border-l border-slate-200 p-0.5 align-top first:border-l-0"
            :class="{ 'bg-slate-50': day.slice(0, 7) !== month }"
          >
            <time
              :datetime="day"
              :aria-label="dayLabel(day)"
              :aria-current="day === today ? 'date' : undefined"
              class="px-1 text-xs tabular-nums"
              :class="day === today ? 'font-bold text-navy-900 underline' : day.slice(0, 7) === month ? 'text-slate-600' : 'text-slate-400'"
              >{{ Number(day.slice(8)) }}</time
            >
            <ul class="space-y-0.5">
              <li v-for="e in list" :key="e.id">
                <NuxtLink
                  :to="`${base}/events/${e.id}`"
                  class="block truncate rounded-sm px-1 hover:no-underline"
                  :class="[
                    e.onRoster && e.answer !== 'not_going' ? 'bg-brand text-white hover:bg-brand-strong' : 'bg-navy-100 text-navy-900 hover:bg-navy-50',
                    { 'line-through': e.standing && isOff(e.standing) },
                  ]"
                  :title="note(e) ? `${e.title}: ${note(e)}` : e.title"
                >
                  <TeamBurgee v-if="e.regatta?.hosts[0]" :slug="e.regatta.hosts[0].slug" size="xs" class="mr-0.5" />
                  <span v-if="time(e, day)" class="mr-1 text-xs opacity-80">{{ time(e, day) }}</span
                  ><RideSign v-if="e.endDate >= today" :ride="e.ride" compact class="mr-1" />{{ e.title }}
                </NuxtLink>
              </li>
            </ul>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="mt-1 text-xs text-slate-500">
      Solid blue: you're on the roster, unless you said you're not going.
      <template v-if="hasRides">A car with ✓: you have a seat. With ?: you still need one.</template>
    </p>
  </div>
</template>
