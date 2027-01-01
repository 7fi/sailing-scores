<script setup lang="ts">
import type { HubEvent } from '~~/shared/types/hub'
import type { Column } from '~/types/table'
import { eventDates, timeLabel, timeRange } from '~~/shared/utils/calendar'
import { dateRange, dayLabel } from '~~/shared/utils/format'
import { isOff, standingLabel } from '~~/shared/utils/schedule'
import { weekOf } from '~~/shared/utils/weekend'
import { attendanceMarks, hubEventKinds, rsvpAnswers } from '~/utils/labels'

/** The team's events in the order given, under a header for each Monday–Sunday week: a table, or on phones a list to answer in. */
const props = defineProps<{ events: HubEvent[]; empty: string }>()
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

// ---------------------------------------------------------------- the list for phones
const weeks = computed(() => [...Map.groupBy(props.events, byWeek.by)].map(([start, events]) => ({ start, label: byWeek.label(events[0]!), events })))
/** "Sat", "Jan", "2" */
const day = (e: HubEvent) => dayLabel(e.startDate).split(' ')
const isToday = (e: HubEvent) => e.startDate <= hub.value.today && isAhead(e)
const details = (e: HubEvent) => [e.endDate !== e.startDate && eventDates(e), time(e), where(e)].filter(Boolean).join(' · ')
/** Those still to answer get three buttons, and keep them once answered so that nothing moves under the next tap. */
const big = ref(new Set<number>())
watch(() => props.events, (events) => {
  for (const e of events) if (canAnswer(e) && !e.answer) big.value.add(e.id)
}, { immediate: true })
</script>

<template>
  <div>
    <div class="md:hidden">
      <section v-for="w in weeks" :key="w.start" class="mb-3">
        <h3 class="mb-1 text-xs font-semibold text-slate-500">{{ w.label }}</h3>
        <ul class="divide-y divide-slate-200 rounded border border-slate-200 bg-surface text-ui leading-5">
          <li v-for="e in w.events" :key="e.id" class="row px-2.5 py-2.5">
            <RowLink :to="`${base}/events/${e.id}`" />
            <div class="flex items-start gap-3">
              <div class="w-9 shrink-0 text-center leading-none" :class="isToday(e) ? 'text-navy-700' : 'text-slate-900'" aria-hidden="true">
                <span class="block text-[11px] font-medium" :class="{ 'text-slate-500': !isToday(e) }">{{ isToday(e) ? 'Today' : day(e)[0] }}</span>
                <span class="mt-1 block text-xl font-semibold tabular-nums">{{ day(e)[2] }}</span>
              </div>
              <div class="min-w-0 flex-1">
                <span class="flex items-center gap-1.5">
                  <TeamBurgee v-for="h in e.regatta?.hosts.slice(0, 1)" :key="h.slug" :slug="h.slug" size="xs" :label="`Host: ${h.schoolName}`" />
                  <NuxtLink :to="`${base}/events/${e.id}`" class="min-w-0 font-semibold break-words text-slate-900" :aria-label="`${e.title}, ${eventDates(e)}`">{{ e.title }}</NuxtLink>
                </span>
                <p v-if="details(e)" class="text-[13px] text-slate-600">{{ details(e) }}</p>
                <p class="flex flex-wrap items-center gap-x-2 text-[13px] text-slate-500">
                  <span v-if="note(e)" :class="isOff(e.standing!) ? 'font-medium text-slate-900' : ''">{{ note(e) }}</span>
                  <span v-if="roster(e) !== '–'" :class="{ 'font-medium text-slate-700': e.onRoster && !e.asksRsvp && !e.everyone }">{{ roster(e) }}</span>
                  <span v-if="!e.attendance && e.myMark" class="font-medium text-slate-700">{{ attendanceMarks[e.myMark] }}</span>
                  <RideSign v-if="isAhead(e)" :ride="e.ride" />
                </p>
              </div>
              <HubRsvp v-if="canAnswer(e) && !big.has(e.id)" :event="e" menu class="shrink-0" />
              <span v-else-if="!canAnswer(e) && !e.attendance && !e.myMark && e.answer" class="shrink-0 text-[13px] text-slate-600">{{ rsvpAnswers[e.answer] }}</span>
            </div>
            <HubRsvp v-if="canAnswer(e) && big.has(e.id)" :event="e" bare class="mt-2" />
            <NuxtLink v-if="e.toMark" :to="`${base}/events/${e.id}?mark=1`" class="btn mt-2 w-full">Mark who came</NuxtLink>
          </li>
        </ul>
      </section>
      <p v-if="!events.length" class="rounded border border-slate-200 bg-surface py-6 text-center text-ui text-slate-500">{{ empty }}</p>
    </div>
    <DataTable class="max-md:hidden" :columns="columns" :rows="events" :row-key="(e) => e.id" :row-link="(e) => `${base}/events/${e.id}`" :group="byWeek">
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
  </div>
</template>
