<script setup lang="ts">
import type { Column } from '~/types/table'
import type { AttendanceMark, HubPerson } from '~~/shared/types/hub'
import { cameShare, cameText, tallyMarks, type Tally } from '~~/shared/utils/attendance'
import { isIsoDate } from '~~/shared/utils/calendar'
import { dateRange, dayLabel, seasonName } from '~~/shared/utils/format'
import { useAttendance } from '~/services/hub'
import { attendanceMarks } from '~/utils/labels'

/**
 * Who comes to practice: for managers a row for each person, or one person's practices (`?person=`); for a sailor their
 * own. For a season (`?season=`, the current one by default) or between two dates (`?from=` and `?to=`).
 */
const { data: hub, team, base, onUpdate } = useHub()
useSeoMeta({ title: () => `Attendance · ${hub.value.team.schoolName}` })
const route = useRoute()
const text = (v: unknown) => (typeof v === 'string' && v ? v : undefined)
const period = computed(() => {
  const [from, to] = [text(route.query.from), text(route.query.to)]
  return from && to && isIsoDate(from) && isIsoDate(to) ? { from, to } : { season: text(route.query.season) }
})
const { data, error, refresh } = await useAttendance(team, period)
onUpdate((e) => {
  if (e.type === 'practice' || e.type === 'events' || e.type === 'ready') refresh()
})

const page = computed(() => `${base.value}/attendance`)
/** The dates in the boxes, which follow the season until they're changed. */
const from = ref('')
const to = ref('')
watch(data, (d) => d && ([from.value, to.value] = [d.from, d.to]), { immediate: true })
function usePeriod() {
  if (isIsoDate(from.value) && isIsoDate(to.value) && from.value <= to.value) navigateTo({ query: { ...route.query, season: undefined, from: from.value, to: to.value } })
}
const periodName = computed(() => (data.value?.season ? seasonName(data.value.season) : data.value ? dateRange(data.value.from, data.value.to, true) : ''))

// ---------------------------------------------------------------- everyone
interface Row {
  person: HubPerson
  onTeam: boolean
  tally: Tally
  marks: { event: number; mark: AttendanceMark }[]
}
/** How many of someone's latest practices the row of marks shows. */
const LATEST = 12
const practices = computed(() => new Map((data.value?.practices ?? []).map((p) => [p.id, p])))
const rows = computed<Row[]>(() =>
  (data.value?.people ?? [])
    .map((p) => ({ ...p, tally: tallyMarks(p.marks.map((m) => m.mark)) }))
    // Under equal shares, whoever missed more comes first.
    .sort((a, b) => b.tally.missed - a.tally.missed),
)
const columns: Column<Row>[] = [
  { key: 'name', label: 'Name', sort: (r) => r.person.name },
  { key: 'came', label: 'Came', sort: (r) => cameShare(r.tally), align: 'right', class: 'w-px whitespace-nowrap' },
  { key: 'late', label: 'Late', sort: (r) => r.tally.late, firstDir: 'desc', align: 'right', class: 'hidden w-px sm:table-cell' },
  { key: 'missed', label: 'Missed', sort: (r) => r.tally.missed, firstDir: 'desc', align: 'right', class: 'hidden w-px sm:table-cell' },
  { key: 'excused', label: 'Excused', sort: (r) => r.tally.excused, firstDir: 'desc', align: 'right', class: 'hidden w-px sm:table-cell' },
  { key: 'latest', label: 'Latest', class: 'w-px whitespace-nowrap' },
]
const personLink = (key: string | undefined) => {
  const query = new URLSearchParams(Object.entries({ ...period.value, person: key }).filter((q): q is [string, string] => !!q[1]))
  return `${page.value}${query.size ? `?${query}` : ''}`
}
const about = (event: number) => dayLabel(practices.value.get(event)!.date)

// ---------------------------------------------------------------- one person
const chosen = computed(() => (hub.value.manager ? rows.value.find((r) => r.person.key === route.query.person) : rows.value[0]))
const theirs = computed(() =>
  (chosen.value?.marks ?? []).map((m) => ({ ...practices.value.get(m.event)!, mark: m.mark })).reverse(),
)
const ownColumns: Column<(typeof theirs.value)[number]>[] = [
  { key: 'date', label: 'Date', class: 'w-px whitespace-nowrap' },
  { key: 'title', label: 'Practice' },
  { key: 'mark', label: 'Attendance', class: 'w-px whitespace-nowrap' },
]
const summary = computed(() => {
  const t = chosen.value!.tally
  const rest = (['late', 'missed', 'excused'] as const).filter((m) => t[m]).map((m) => `${t[m]} ${m}`)
  return `Came to ${t.came} of ${t.of}${t.of ? ` (${cameText(t)})` : ''}${rest.length ? `. ${rest.join(', ')}.` : '.'}`
})
const UNMARKED = 8
</script>

<template>
  <div>
    <p v-if="error || !data" class="text-[13px] text-red-700">Could not load the attendance. Reload the page to try again.</p>
    <template v-else>
      <div class="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]">
        <SeasonPicker v-if="data.season && data.seasons.length" :seasons="data.seasons" :current="data.season" :to="(s) => `${page}?season=${s}`" />
        <NuxtLink v-else :to="page">This season</NuxtLink>
        <form class="flex flex-wrap items-center gap-1.5 text-slate-600" @submit.prevent="usePeriod">
          <label>From <input v-model="from" type="date" required class="input" @change="usePeriod" /></label>
          <label>to <input v-model="to" type="date" required :min="from" class="input" @change="usePeriod" /></label>
        </form>
      </div>

      <p v-if="hub.manager && data.unmarked.length" class="mb-2 text-[13px] text-slate-600">
        {{ data.unmarked.length }} {{ data.unmarked.length === 1 ? 'practice hasn\'t' : 'practices haven\'t' }} been marked, so {{ data.unmarked.length === 1 ? 'it counts' : 'they count' }} for nobody:
        <template v-for="(p, i) in data.unmarked.slice(0, UNMARKED)" :key="p.id">{{ i ? ', ' : '' }}<NuxtLink :to="`${base}/events/${p.id}?mark=1`" :title="p.title" class="whitespace-nowrap">{{ dayLabel(p.date) }}</NuxtLink></template
        >{{ data.unmarked.length > UNMARKED ? ` and ${data.unmarked.length - UNMARKED} earlier` : '' }}.
      </p>

      <section v-if="chosen && (!hub.manager || route.query.person)" class="max-w-xl">
        <NuxtLink v-if="hub.manager" :to="personLink(undefined)" class="text-[13px]">‹ Everyone</NuxtLink>
        <h2 class="text-base font-semibold">
          <NuxtLink v-if="hub.manager && chosen.person.slug" :to="`/profile/${chosen.person.slug}`">{{ chosen.person.name }}</NuxtLink>
          <template v-else>{{ hub.manager ? chosen.person.name : 'Your attendance' }}</template>
        </h2>
        <p class="mb-1.5 text-[13px] text-slate-600">{{ periodName }}. {{ summary }}</p>
        <DataTable :columns="ownColumns" :rows="theirs" :row-key="(p) => p.id" :row-link="(p) => `${base}/events/${p.id}`">
          <template #cell-date="{ row }"><span class="tabular-nums">{{ dayLabel(row.date) }}</span></template>
          <template #cell-title="{ row }"><NuxtLink :to="`${base}/events/${row.id}`">{{ row.title }}</NuxtLink></template>
          <template #cell-mark="{ row }"
            ><span class="inline-flex items-center gap-1.5"><AttendanceTag :mark="row.mark" /><span aria-hidden="true">{{ attendanceMarks[row.mark] }}</span></span></template
          >
        </DataTable>
        <p class="mt-1.5 text-xs text-slate-500">
          Only practices a manager has marked count, and excused ones don't.
          <template v-if="!hub.manager">You and your team's managers see this. If something is wrong, tell them.</template>
        </p>
      </section>

      <template v-else-if="hub.manager">
        <p v-if="route.query.person" class="mb-2 text-[13px] text-slate-600">Nothing was marked for them in {{ periodName }}. <NuxtLink :to="personLink(undefined)">Everyone</NuxtLink></p>
        <template v-if="rows.length">
          <DataTable fit :columns="columns" :rows="rows" :row-key="(r) => r.person.key" :row-link="(r) => personLink(r.person.key)" :initial-sort="{ key: 'came', dir: 'asc' }">
            <template #cell-name="{ row }">
              <NuxtLink :to="personLink(row.person.key)" class="font-medium break-words">{{ row.person.name }}</NuxtLink>
              <span class="ml-1 text-xs text-slate-500">{{ row.onTeam ? (row.person.role ?? row.person.gradYear) : 'not on the team now' }}</span>
            </template>
            <template #cell-came="{ row }">
              <span class="tabular-nums">{{ row.tally.came }} of {{ row.tally.of }}</span>
              <span class="ml-1.5 inline-block w-10 text-slate-500 tabular-nums">{{ cameText(row.tally) }}</span>
            </template>
            <template #cell-late="{ row }"><span class="tabular-nums">{{ row.tally.late || '–' }}</span></template>
            <template #cell-missed="{ row }"><span class="tabular-nums">{{ row.tally.missed || '–' }}</span></template>
            <template #cell-excused="{ row }"><span class="tabular-nums">{{ row.tally.excused || '–' }}</span></template>
            <template #cell-latest="{ row }">
              <span class="flex justify-end gap-0.5">
                <AttendanceTag
                  v-for="(m, i) in row.marks.slice(-LATEST)"
                  :key="m.event"
                  :mark="m.mark"
                  :about="about(m.event)"
                  :class="{ 'max-sm:hidden': i < Math.min(row.marks.length, LATEST) - 5 }"
                />
              </span>
            </template>
          </DataTable>
          <p class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            <span v-for="(label, mark) in attendanceMarks" :key="mark" class="inline-flex items-center gap-1"><AttendanceTag :mark="mark" /><span aria-hidden="true">{{ label.toLowerCase() }}</span></span>
            <span>{{ data.practices.length }} {{ data.practices.length === 1 ? 'practice' : 'practices' }} marked, the latest on the right. Late counts as having come, and excused doesn't count.</span>
          </p>
        </template>
        <p v-else class="text-[13px] text-slate-500">
          No practice has been marked in {{ periodName }}. Once one has started, open it and choose Mark who came.
        </p>
      </template>
      <p v-else class="text-[13px] text-slate-500">
        Nothing for you in {{ periodName }} yet. When a manager marks who came to a practice, yours shows up here. Only you and the managers see it.
      </p>
    </template>
  </div>
</template>
