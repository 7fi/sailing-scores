<script setup lang="ts">
import type { HubEvent } from '~~/shared/types/hub'
import type { Column } from '~/types/table'
import { eventDates, timeLabel, timeRange } from '~~/shared/utils/calendar'
import { dateRange } from '~~/shared/utils/format'
import { isOff, standingLabel } from '~~/shared/utils/schedule'
import { weekOf } from '~~/shared/utils/weekend'
import { attendanceMarks, hubEventKinds, rsvpAnswers } from '~/utils/labels'

/** The team's events in the order given, under a header for each Monday–Sunday week. */
defineProps<{ events: HubEvent[]; empty: string }>()
const { data: hub, base } = useHub()

const columns: Column<HubEvent>[] = [
  { key: 'date', label: 'Date', class: 'w-px whitespace-nowrap' },
  { key: 'time', label: 'Time', class: 'hidden w-px whitespace-nowrap sm:table-cell' },
  { key: 'title', label: 'Event' },
  { key: 'where', label: 'Where', class: 'hidden md:table-cell' },
  { key: 'roster', label: 'Roster', class: 'w-px whitespace-nowrap' },
]
const byWeek = {
  by: (e: HubEvent) => weekOf(e.startDate).start,
  label: (e: HubEvent) => {
    const w = weekOf(e.startDate)
    return dateRange(w.start, w.end)
  },
}
/** For a regatta, when the team meets, and when it has to report on the first day. */
const time = (e: HubEvent) => {
  const t = timeRange(e.startTime, e.endTime)
  if (!e.regatta) return t ?? 'All day'
  const report = e.standing?.reportTime && !isOff(e.standing) ? `Report ${timeLabel(e.standing.reportTime)}` : null
  return [t && `Meet ${t}`, report].filter(Boolean).join(', ')
}
const note = (e: HubEvent) => e.standing && standingLabel(e.standing)
const where = (e: HubEvent) => (e.regatta ? e.regatta.venue?.name : e.location)
/** What kind of event it is, unless its name says so. */
const kind = (e: HubEvent) => {
  const label = hubEventKinds[e.kind]!
  return e.regatta || e.kind === 'other' || e.title.toLowerCase().includes(label.toLowerCase()) ? null : label
}
function roster(e: HubEvent) {
  if (e.attendance) return `${e.attendance.came} of ${e.attendance.people} came`
  if (e.asksRsvp) return `${e.goingCount} going${e.maybeCount ? `, ${e.maybeCount} maybe` : ''}`
  if (e.planning) return e.everyone || e.rosterCount ? `${e.everyone ? 'Everyone' : e.rosterCount}, not published` : '–'
  if (e.everyone) return 'Everyone'
  const others = e.rosterCount - (e.onRoster ? 1 : 0)
  if (e.onRoster) return others ? `You + ${others}` : 'You'
  return others ? String(others) : '–'
}
const isAhead = (e: HubEvent) => e.endDate >= hub.value.today
const canAnswer = (e: HubEvent) => e.asksRsvp && e.onRoster && isAhead(e)
</script>

<template>
  <DataTable :columns="columns" :rows="events" :row-key="(e) => e.id" :row-link="(e) => `${base}/events/${e.id}`" :group="byWeek">
    <template #cell-date="{ row }">
      <span class="tabular-nums">{{ eventDates(row) }}</span>
      <span v-if="time(row)" class="block text-xs text-slate-500 sm:hidden">{{ time(row) }}</span>
    </template>
    <template #cell-time="{ row }"
      ><span class="text-slate-600 tabular-nums">{{ time(row) }}</span></template
    >
    <template #cell-title="{ row }">
      <span class="flex flex-wrap items-center gap-x-1.5">
        <span class="inline-flex max-w-full items-center gap-1.5">
          <TeamBurgee v-for="h in row.regatta?.hosts" :key="h.slug" :slug="h.slug" size="xs" :label="`Host: ${h.schoolName}`" />
          <NuxtLink :to="`${base}/events/${row.id}`" class="font-medium">{{ row.title }}</NuxtLink>
          <span v-if="kind(row)" class="hidden text-slate-500 sm:inline">{{ kind(row) }}</span>
          <span v-if="note(row)" class="whitespace-nowrap" :class="isOff(row.standing!) ? 'font-medium text-slate-900' : 'text-slate-500'">{{ note(row) }}</span>
        </span>
        <RideSign v-if="isAhead(row)" :ride="row.ride" />
      </span>
      <span v-if="where(row)" class="block text-xs text-slate-500 md:hidden">{{ where(row) }}</span>
    </template>
    <template #cell-where="{ row }"
      ><span class="text-slate-600">{{ where(row) }}</span></template
    >
    <template #cell-roster="{ row }">
      <div class="flex flex-col gap-x-2 sm:flex-row sm:items-center">
        <HubRsvp v-if="canAnswer(row)" :event="row" menu />
        <!-- Next to how many came, a manager's own would read as part of the count. -->
        <span v-else-if="!row.attendance && (row.myMark || row.answer)" class="font-medium">{{ row.myMark ? attendanceMarks[row.myMark] : rsvpAnswers[row.answer!] }}</span>
        <span :class="row.onRoster && !row.asksRsvp ? 'font-medium' : 'text-slate-600'">{{ roster(row) }}</span>
        <NuxtLink v-if="row.toMark" :to="`${base}/events/${row.id}?mark=1`">Mark who came</NuxtLink>
      </div>
    </template>
    <template #empty>{{ empty }}</template>
  </DataTable>
</template>
