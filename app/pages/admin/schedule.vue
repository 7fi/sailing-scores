<script setup lang="ts">
import type { ReportEvent, ScheduleDuplicate, ScheduleJoin, ScheduleUnmatched, StoredReportEvent } from '~~/shared/types/schedule'
import { dateRange } from '~~/shared/utils/format'
import { SCHEDULE_SHEETS } from '~~/shared/utils/schedule'
import { joinRegattas, keepRegattasApart, placeScheduleEvent, useAdminSchedule } from '~/services/admin'

/**
 * The season's schedule, read from ICSA's and the conferences' sheets every six hours: what the last reading did, and
 * regattas it wasn't sure of, to join or separate.
 */
definePageMeta({ middleware: 'admin' })
useSeoMeta({ title: 'Schedule · Admin' })

const { data, refresh } = await useAdminSchedule()

const action = useAction()
const done = ref<string | null>(null)
async function act(what: () => Promise<unknown>, said: string) {
  done.value = null
  if (await action.run(what)) done.value = said
  // Someone else, or the sync, may have changed it too.
  await refresh()
}
const joinPair = (d: ScheduleDuplicate) => {
  if (!confirm(`Make ${d.gone.regatta.name} part of ${d.keep.regatta.name}? Hub events and everything else about it move over. This can't be undone.`)) return
  return act(() => joinRegattas({ keep: d.keep.regatta.id, gone: d.gone.regatta.id }), `Joined ${d.gone.regatta.name} into ${d.keep.regatta.name}.`)
}
const different = (d: ScheduleDuplicate) =>
  act(() => keepRegattasApart(d.keep.regatta.id, d.gone.regatta.id), `${d.keep.regatta.name} and ${d.gone.regatta.name} stay separate.`)
const place = (u: ScheduleUnmatched, to: { id: number; name: string } | null) =>
  act(() => placeScheduleEvent(u.event.id, to?.id ?? null), to ? `${u.event.name} is ${to.name}.` : `Added ${u.event.name}.`)
const separate = (j: ScheduleJoin, e: StoredReportEvent) => {
  if (!confirm(`Give ${e.name} (${sheet(e)}) a regatta of its own, separate from ${j.regatta.name}?`)) return
  return act(() => placeScheduleEvent(e.id, null), `${e.name} is a regatta of its own now.`)
}

// ---------------------------------------------------------------- two chosen by hand
const keep = ref<number | null>(null)
const gone = ref<number | null>(null)
const items = computed(() => (data.value?.regattas ?? []).map((r) => ({ value: r.id, label: r.name, detail: dateRange(r.startDate, r.endDate, true), scheduled: r.scheduled })))
async function joinChosen() {
  const [k, g] = [keep.value, gone.value].map((id) => items.value.find((i) => i.value === id))
  if (!k || !g || !confirm(`Make ${g.label} part of ${k.label}? This can't be undone.`)) return
  await act(() => joinRegattas({ keep: k.value, gone: g.value }), `Joined ${g.label} into ${k.label}.`)
  if (!action.errors.value.length) keep.value = gone.value = null
}

// ---------------------------------------------------------------- the last reading
const sheet = (e: Pick<ReportEvent, 'source'>) => SCHEDULE_SHEETS[e.source].name
const report = computed(() => data.value?.report)
const readTabs = computed(() => report.value?.tabs.filter((t) => !t.error).length ?? 0)
/** The tabs that couldn't be read, by what went wrong, which is usually the same for all. */
const unread = computed(() =>
  [...Map.groupBy(report.value?.tabs.filter((t) => t.error) ?? [], (t) => t.error!)].map(([error, tabs]) => ({ error, tabs: tabs.map((t) => `${t.name} (${sheet(t)})`) })),
)
const lists = computed(() => {
  const r = report.value
  if (!r) return []
  return [
    { label: 'Added', events: r.added },
    { label: 'Already here', events: r.attached },
    { label: 'Changed', events: r.changed },
    { label: 'Gone from the sheet', events: r.gone },
  ].filter((l) => l.events.length)
})
const filter = ref('')
const joins = computed(() => {
  const q = filter.value.trim().toLowerCase()
  return (data.value?.joins ?? []).filter((j) => !q || [j.regatta.name, ...j.events.map((e) => e.name)].some((n) => n.toLowerCase().includes(q)))
})
const days = (r: { startDate: string; endDate: string }) => dateRange(r.startDate, r.endDate, true)
// The tables only have what's ahead, so the year goes without saying.
const coming = (r: { startDate: string; endDate: string }) => dateRange(r.startDate, r.endDate)
const to = (r: { season: string; slug: string }) => `/${r.season}/${r.slug}`
</script>

<template>
  <div>
    <AdminTabs />
    <div v-if="data" class="space-y-5">
      <p v-if="done" class="text-[13px]" role="status">{{ done }}</p>
      <FormErrors :errors="action.errors.value" />

      <section>
        <SectionHeading>Last reading</SectionHeading>
        <p v-if="!data.readAt" class="text-[13px] text-slate-500">The schedule hasn't been read yet. The sync reads it every six hours.</p>
        <template v-else>
          <p class="text-[13px]">
            {{ data.readAt }}.
            <template v-if="!data.finished">It didn't finish, so nothing was changed. </template>
            <template v-else-if="readTabs && !lists.length">Nothing had changed. </template>
            <template v-if="report">Read {{ readTabs }} of {{ report.tabs.length }} sheets, with {{ report.requests }} requests.</template>
          </p>
          <ul v-if="report && (report.warnings.length || unread.length)" class="mt-1 list-disc pl-5 text-[13px]">
            <li v-for="u in unread" :key="u.error" class="font-medium">Couldn't read {{ u.tabs.join(', ') }}: {{ u.error }}</li>
            <li v-for="w in report.warnings" :key="w">{{ w }}</li>
          </ul>
          <p v-if="report?.unknownCodes.length" class="mt-1 text-[13px]">
            Team codes nobody here has:
            <span v-for="(c, i) in report.unknownCodes" :key="`${c.source}${c.code}`"
              ><template v-if="i">, </template><span class="font-medium">{{ c.code }}</span> ({{ sheet(c) }}, {{ c.events.slice(0, 3).join(', ') }}<template v-if="c.events.length > 3"> and {{ c.events.length - 3 }} more</template>)</span
            >.
          </p>
          <details v-for="l in lists" :key="l.label" class="mt-1 text-[13px]" :open="l.events.length <= 10">
            <summary class="cursor-pointer">{{ l.label }} <span class="text-slate-500">{{ l.events.length }}</span></summary>
            <ul class="pl-4 leading-5">
              <li v-for="e in l.events" :key="`${e.source}${e.name}${e.startDate}`">
                <span class="text-slate-500 tabular-nums">{{ days(e) }}</span> {{ e.name }}
                <span class="text-slate-500">{{ sheet(e) }}<template v-if="e.note">: {{ e.note }}</template></span>
              </li>
            </ul>
          </details>
        </template>
      </section>

      <section>
        <SectionHeading>Possible duplicates <span class="font-normal">{{ data.duplicates.length || '' }}</span></SectionHeading>
        <p v-if="!data.duplicates.length" class="text-[13px] text-slate-500">None.</p>
        <div v-else class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
          <table class="text-[13px] leading-5">
            <tbody v-for="d in data.duplicates" :key="`${d.keep.regatta.id}-${d.gone.regatta.id}`" class="border-b border-slate-200 last:border-0">
              <tr v-for="(r, i) in [d.keep, d.gone]" :key="r.regatta.id">
                <td class="px-2 py-0.5 align-top whitespace-nowrap text-slate-600 tabular-nums">{{ coming(r.regatta) }}</td>
                <td class="px-2 py-0.5 align-top">
                  <NuxtLink :to="to(r.regatta)" target="_blank" class="font-medium">{{ r.regatta.name }}</NuxtLink>
                  <span class="ml-1 text-slate-500 sm:hidden">{{ r.from }}</span>
                </td>
                <td class="hidden px-2 py-0.5 text-slate-600 sm:table-cell">{{ r.regatta.hosts.map((h) => h.schoolName).join(', ') }}</td>
                <td class="hidden px-2 py-0.5 whitespace-nowrap text-slate-500 sm:table-cell">{{ r.from }}</td>
                <td v-if="!i" rowspan="2" class="px-2 py-1 align-top">
                  <span class="flex flex-col gap-1 sm:flex-row">
                    <button type="button" class="btn" :disabled="action.pending.value" @click="joinPair(d)">Join</button>
                    <button type="button" class="btn" :disabled="action.pending.value" @click="different(d)">Different</button>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <SectionHeading>Not added <span class="font-normal">{{ data.unmatched.length || '' }}</span></SectionHeading>
        <p v-if="!data.unmatched.length" class="text-[13px] text-slate-500">Every coming event on the sheets has a regatta.</p>
        <div v-else class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
          <table class="text-[13px] leading-5">
            <tbody class="divide-y divide-slate-100">
              <tr v-for="u in data.unmatched" :key="u.event.id">
                <td class="px-2 py-1 align-top whitespace-nowrap text-slate-600 tabular-nums">{{ coming(u.event) }}</td>
                <td class="px-2 py-1 align-top">
                  <span class="font-medium">{{ u.event.name }}</span> <span class="text-slate-500">{{ sheet(u.event) }}</span>
                  <span class="block text-slate-600">{{ u.event.note }}</span>
                </td>
                <td class="px-2 py-1 align-top">
                  <span class="flex flex-wrap gap-1">
                    <button v-for="r in u.like" :key="r.id" type="button" class="btn" :disabled="action.pending.value" @click="place(u, r)">It's {{ r.name }}, {{ dateRange(r.startDate, r.endDate) }}</button>
                    <button type="button" class="btn" :disabled="action.pending.value" @click="place(u, null)">Add it</button>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <SectionHeading>Join two regattas</SectionHeading>
        <form class="flex flex-wrap items-end gap-2" @submit.prevent="joinChosen">
          <div class="w-full sm:w-80">
            <label for="schedule-gone" class="field-label">From the schedule</label>
            <SearchSelect v-model="gone" input-id="schedule-gone" :items="items.filter((i) => i.scheduled)" clearable />
          </div>
          <div class="w-full sm:w-80">
            <label for="schedule-keep" class="field-label">Into</label>
            <SearchSelect v-model="keep" input-id="schedule-keep" :items="items.filter((i) => i.value !== gone)" clearable />
          </div>
          <button type="submit" class="btn btn-primary" :disabled="!keep || !gone || action.pending.value">Join</button>
        </form>
      </section>

      <section>
        <SectionHeading>Put together <span class="font-normal">{{ data.joins.length || '' }}</span></SectionHeading>
        <details class="text-[13px]">
          <summary class="mb-1 cursor-pointer">Regattas made from more than one sheet, or that were here already</summary>
          <input v-model="filter" type="search" placeholder="Filter by name…" aria-label="Filter by name" class="input mb-2 w-full sm:w-52" />
          <div v-if="joins.length" class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
            <table class="leading-5">
              <tbody class="divide-y divide-slate-100">
                <tr v-for="j in joins" :key="j.regatta.id">
                  <td class="px-2 py-1 align-top whitespace-nowrap text-slate-600 tabular-nums">{{ coming(j.regatta) }}</td>
                  <td class="px-2 py-1 align-top">
                    <NuxtLink :to="to(j.regatta)" target="_blank" class="font-medium">{{ j.regatta.name }}</NuxtLink>
                    <span class="block text-slate-500">{{ j.from }}</span>
                  </td>
                  <td class="px-2 py-1 align-top">
                    <ul>
                      <li v-for="e in j.events" :key="e.id">
                        {{ sheet(e) }}: {{ e.name }} <span class="text-slate-500">{{ dateRange(e.startDate, e.endDate) }}</span>
                        <button type="button" class="btn-link ml-1" :disabled="action.pending.value" @click="separate(j, e)">Separate</button>
                      </li>
                    </ul>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="text-slate-500">None{{ filter ? ' match' : '' }}.</p>
        </details>
      </section>
    </div>
  </div>
</template>
