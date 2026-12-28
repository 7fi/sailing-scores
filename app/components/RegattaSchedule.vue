<script setup lang="ts">
import type { RegattaSchedule, ScheduledBoat } from '~~/shared/types/schedule'
import type { RegattaSummary } from '~~/shared/types/api'
import { timeLabel } from '~~/shared/utils/calendar'
import { dateRange, dayLabel } from '~~/shared/utils/format'
import { reportLabel, scheduleName } from '~~/shared/utils/schedule'

/** What the season's schedule says about a regatta before it's over. While it's being sailed, that's only when to report. */
const props = defineProps<{ regatta: RegattaSummary; schedule: RegattaSchedule }>()

const report = computed(() => reportLabel(props.schedule, props.regatta))
/** Why it isn't on, if it isn't. */
const off = computed(() => {
  const { cancelled, gone } = props.schedule
  if (cancelled) return `Called off, by ${scheduleName(props.schedule.source)}.`
  if (gone) return `This regatta isn't on ${scheduleName(props.schedule.source)} any more. What follows is what it last said.`
  return props.regatta.hidden ? 'No results came in for this regatta.' : null
})
const facts = computed(() => {
  const s = props.schedule
  const deadline = s.dropDeadline && dayLabel(s.dropDeadline)
  // "1 Month" says how the day was worked out; a date on the sheet says the same again.
  const rule = s.dropDeadlineText && /mon|w(?:ee)?k|day/i.test(s.dropDeadlineText) && !/mon,|day,/i.test(s.dropDeadlineText) ? ` (${s.dropDeadlineText.toLowerCase()} before)` : ''
  return [
    { label: 'Report', value: report.value },
    { label: 'Start', value: s.startTime && timeLabel(s.startTime) },
    { label: 'Format', value: s.format },
    { label: 'Boats', value: s.boats },
    { label: 'Where', value: s.place },
    { label: 'Drop out by', value: off.value ? null : deadline ? `${deadline}${rule}` : s.dropDeadlineText },
    { label: 'Notes', value: s.notes },
  ].filter((f): f is { label: string; value: string } => !!f.value)
})
const name = (b: ScheduledBoat) => `${b.team?.schoolName ?? b.code}${b.boat > 1 ? ` ${b.boat}` : ''}`
const dropped = (boats: ScheduledBoat[]) => boats.map((b) => `${name(b)}${b.droppedOn ? ` (${dateRange(b.droppedOn, b.droppedOn)})` : ''}`).join(', ')
const berths = (c: RegattaSchedule['conferences'][number]) =>
  c.berths === null ? '' : c.open ? `${c.scheduled.length} of ${c.berths}` : String(c.scheduled.length)
</script>

<template>
  <p v-if="regatta.status !== 'scheduled'">
    <span v-if="report" class="text-[13px]"><span class="font-medium">Report</span> {{ report }}</span>
  </p>
  <div v-else class="mb-4 space-y-3">
    <p v-if="off" class="text-[13px] font-medium" role="status">{{ off }}</p>
    <div class="flex flex-wrap items-start gap-x-8 gap-y-3">
      <dl v-if="facts.length" class="grid max-w-xl min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[13px] leading-5">
        <template v-for="f in facts" :key="f.label">
          <dt class="text-slate-500">{{ f.label }}</dt>
          <dd class="break-words whitespace-pre-line" :class="{ 'font-medium': f.label === 'Report' || f.label === 'Start' }">{{ f.value }}</dd>
        </template>
      </dl>
      <section v-if="schedule.conferences.length" class="min-w-0">
        <SectionHeading>Scheduled</SectionHeading>
        <div class="max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
          <table class="text-[13px] leading-5">
            <tbody class="divide-y divide-slate-100">
              <tr v-for="c in schedule.conferences" :key="c.conference ?? ''">
                <th scope="row" class="px-2 py-1 text-left align-top font-medium whitespace-nowrap">{{ c.conference ?? 'Others' }}</th>
                <td class="px-2 py-1 text-right align-top whitespace-nowrap text-slate-500 tabular-nums" :title="c.berths === null ? undefined : 'Berths taken'">{{ berths(c) }}</td>
                <td class="px-2 py-1 align-top">
                  <ul v-if="c.scheduled.length" class="flex flex-wrap gap-x-3">
                    <li v-for="b in c.scheduled" :key="`${b.code}${b.boat}`" class="whitespace-nowrap">
                      <TeamLink v-if="b.team" :team="b.team" size="xs" :suffix="b.boat > 1 ? String(b.boat) : null" />
                      <template v-else>{{ name(b) }}</template>
                    </li>
                  </ul>
                  <span v-else class="text-slate-500">Nobody yet</span>
                  <p v-if="c.alternates.length" class="text-slate-600"><span class="text-slate-500">Alternates</span> {{ c.alternates.map(name).join(', ') }}</p>
                  <p v-if="c.dropped.length" class="text-slate-500">Dropped {{ dropped(c.dropped) }}</p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
    <p class="text-xs text-slate-500">
      From <a :href="schedule.url" target="_blank" rel="noopener">{{ scheduleName(schedule.source) }}</a>, read {{ schedule.readAt }}. Times are where it's sailed.
    </p>
  </div>
</template>
