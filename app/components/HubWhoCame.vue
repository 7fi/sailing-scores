<script setup lang="ts">
import type { AttendanceMark, HubEventDetails, HubMarking, HubPerson } from '~~/shared/types/hub'
import { startingMark, tallyMarks } from '~~/shared/utils/attendance'
import { momentLabel } from '~~/shared/utils/calendar'
import { ATTENDANCE_MARKS, RSVP_ANSWERS } from '~~/shared/validation/constants'
import { clearAttendance, saveAttendance } from '~/services/hub'
import { attendanceMarks, rsvpAnswers } from '~/utils/labels'

/**
 * Who came to a practice, for its managers. The list starts from what people answered, so only the exceptions take
 * a tap, and nothing counts until it's saved. Taps are kept on this device until then, since a dock has bad reception.
 */
const props = defineProps<{ event: HubEventDetails; marking: HubMarking; open?: boolean }>()
const emit = defineEmits<{ refresh: [] }>()
const { data: hub, team } = useHub()

type Taps = Record<string, AttendanceMark | null>
const drafts = useDeviceDrafts<Taps>(() => `attendance:${team.value}`)
const draftId = String(props.event.id)
const editing = ref(!!props.open && !props.marking.saved)
/** What the manager chose, over what the list starts from. Null: leave them out. */
const taps = ref<Taps>({})
watch(
  () => drafts.ready.value,
  (ready) => {
    const kept = ready && drafts.drafts.value[draftId]
    if (!kept) return
    taps.value = { ...kept.value }
    editing.value = true
  },
  { immediate: true },
)
function tap(people: HubPerson[], mark: AttendanceMark | null) {
  taps.value = { ...taps.value, ...Object.fromEntries(people.map((p) => [p.key, mark])) }
  drafts.put(draftId, { value: taps.value, base: String(props.marking.version), at: Date.now() })
}

const saved = computed(() => new Map(props.marking.marks.map((m) => [m.person.key, m.mark])))
/** Coaches count as going without a word, and nobody takes their attendance. */
const roster = computed(() => (props.event.everyone ? hub.value.people : props.event.roster).filter((p) => p.role !== 'coach'))
const others = computed(() => {
  const known = new Set([...roster.value.map((p) => p.key), ...saved.value.keys()])
  return hub.value.people.filter((p) => p.role !== 'coach' && !known.has(p.key))
})
const starts = (p: HubPerson) => (props.marking.saved ? (saved.value.get(p.key) ?? null) : startingMark(props.event.asksRsvp, props.event.answers[p.key]))
const row = (p: HubPerson, start: AttendanceMark | null) => ({ person: p, mark: taps.value[p.key] !== undefined ? taps.value[p.key]! : start })

/** Grouped by what the list starts from, so that nobody jumps when they're marked. */
const groups = computed(() => {
  const added = others.value.filter((p) => taps.value[p.key]).map((p) => row(p, null))
  if (props.marking.saved) {
    return [
      { label: null, rows: props.marking.marks.map((m) => row(m.person, m.mark)) },
      { label: 'On the roster, not marked', rows: roster.value.filter((p) => !saved.value.has(p.key)).map((p) => row(p, null)) },
      { label: 'Came too', rows: added },
    ].filter((g) => g.rows.length)
  }
  const answered = (key: string) => roster.value.filter((p) => (props.event.answers[p.key] ?? 'none') === key)
  const byAnswer = props.event.asksRsvp
    ? [RSVP_ANSWERS[0], RSVP_ANSWERS[1], 'none', RSVP_ANSWERS[2]].map((key) => ({ label: key === 'none' ? 'No answer' : `Said ${rsvpAnswers[key]!.toLowerCase()}`, people: answered(key) }))
    : [{ label: null, people: roster.value }]
  return [...byAnswer.map((g) => ({ label: g.label, rows: g.people.map((p) => row(p, starts(p))) })), { label: 'Came too', rows: added }].filter((g) => g.rows.length)
})
/** Who a group's button marks as there: everyone in it who isn't, but for those already marked by hand. */
const restOf = (rows: { person: HubPerson; mark: AttendanceMark | null }[]) => rows.filter((r) => r.mark !== 'there' && taps.value[r.person.key] === undefined).map((r) => r.person)
const marked = computed(() => groups.value.flatMap((g) => g.rows).flatMap((r) => (r.mark ? [{ person: r.person.key, mark: r.mark }] : [])))
const counts = (marks: AttendanceMark[]) => {
  const t = tallyMarks(marks)
  return ATTENDANCE_MARKS.filter((m) => t[m] || m === 'there').map((m) => `${t[m]} ${attendanceMarks[m].toLowerCase()}`).join(', ')
}

const { pending, errors, run } = useAction()
function stop() {
  editing.value = false
  taps.value = {}
  errors.value = []
  drafts.remove(draftId)
}
async function save() {
  // If someone else saved it meanwhile, the refresh puts their marks under these taps.
  if (await run(() => saveAttendance(team.value, props.event.id, { version: props.marking.version, marks: marked.value }))) stop()
  emit('refresh')
}
async function clear() {
  if (!confirm("Clear who came? The practice then counts for nobody, as if it hadn't been marked.")) return
  await run(() => clearAttendance(team.value, props.event.id, props.marking.version))
  emit('refresh')
}
const choices = computed(() => others.value.filter((p) => !taps.value[p.key]).map((p) => ({ value: p.key, label: p.name, detail: p.gradYear ? String(p.gradYear) : undefined })))
const add = (key: string) => tap([others.value.find((p) => p.key === key)!], 'there')
/** Everyone but those who were simply there, for the summary. */
const exceptions = computed(() =>
  (['late', 'missed', 'excused'] as const).map((mark) => ({ mark, names: props.marking.marks.filter((m) => m.mark === mark).map((m) => m.person.name) })).filter((g) => g.names.length),
)
</script>

<template>
  <section>
    <SectionHeading>
      Attendance
      <span v-if="marking.saved && !editing" class="font-normal normal-case">{{ counts(marking.marks.map((m) => m.mark)) }}</span>
    </SectionHeading>

    <div v-if="!editing" class="text-ui">
      <template v-if="marking.saved">
        <p v-for="g in exceptions" :key="g.mark" class="break-words"><span class="font-medium">{{ attendanceMarks[g.mark] }}:</span> {{ g.names.join(', ') }}</p>
        <p class="text-xs text-slate-500">
          Saved {{ momentLabel(marking.saved) }}{{ marking.saved.by ? ` by ${marking.saved.by}` : '' }}. Only managers see this; everyone sees their own.
        </p>
        <button type="button" class="btn-link mr-3" @click="editing = true">Change</button>
        <button type="button" class="btn-link" :disabled="pending" @click="clear">Clear</button>
      </template>
      <template v-else>
        <button type="button" class="btn" @click="editing = true">Mark who came</button>
        <span class="ml-2 text-slate-500">Not marked yet, so it counts for nobody.</span>
      </template>
    </div>

    <form v-else @submit.prevent="save">
      <p class="mb-1 text-xs text-slate-500">
        {{ marking.saved ? 'Change what was different.' : event.asksRsvp ? 'Starts from what people answered. Change what was different, then save.' : 'Change what was different, then save.' }}
        Tap a mark again to leave someone out.
      </p>
      <div class="rounded border border-slate-200 bg-surface px-2 py-1 text-ui leading-5">
        <div v-for="g in groups" :key="g.label ?? ''" class="not-first:mt-2">
          <h3 v-if="g.label" class="font-semibold">
            {{ g.label }} <span class="font-normal text-slate-500 tabular-nums">{{ g.rows.length }}</span>
            <button v-if="restOf(g.rows).length > 1" type="button" class="btn-link ml-2 font-normal" @click="tap(restOf(g.rows), 'there')">
              {{ restOf(g.rows).length === g.rows.length ? 'All were there' : 'The rest were there' }}
            </button>
          </h3>
          <ul class="columns-[19rem] gap-x-5">
            <li v-for="r in g.rows" :key="r.person.key" class="flex break-inside-avoid items-center gap-2 py-0.5">
              <span class="min-w-0 flex-1 truncate" :class="{ 'text-slate-500': !r.mark }" :title="r.person.name">{{ r.person.name }}</span>
              <span class="inline-flex shrink-0 overflow-hidden rounded border border-slate-300 text-xs" role="group" :aria-label="r.person.name">
                <button
                  v-for="m in ATTENDANCE_MARKS"
                  :key="m"
                  type="button"
                  class="border-l border-slate-300 px-1.5 py-1 first:border-l-0 sm:py-0.5"
                  :class="r.mark !== m ? 'bg-surface text-slate-600 hover:bg-slate-50' : m === 'there' ? 'bg-brand text-white' : m === 'excused' ? 'bg-slate-200 font-medium text-slate-900' : 'bg-amber-100 font-medium text-amber-800'"
                  :aria-pressed="r.mark === m"
                  @click="tap([r.person], r.mark === m ? null : m)"
                >
                  {{ attendanceMarks[m] }}
                </button>
              </span>
            </li>
          </ul>
        </div>
        <p v-if="!groups.length" class="text-slate-500">Nobody is on the roster.</p>
      </div>
      <SearchSelect v-if="choices.length" class="mt-1.5 w-56" :items="choices" reset-on-pick label="Someone else who came" placeholder="Someone else came…" @pick="(p) => add(p.value)" />
      <!-- Stays in reach at the end of a long list. -->
      <div class="sticky bottom-[var(--tabs,0px)] z-10 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 bg-page py-1.5 text-ui">
        <button type="submit" class="btn btn-primary" :disabled="pending || !marked.length">Save</button>
        <button type="button" class="btn" :disabled="pending" @click="stop">Cancel</button>
        <span class="text-slate-600 tabular-nums" role="status">{{ counts(marked.map((m) => m.mark)) }}</span>
        <FormErrors :errors="errors" class="basis-full" />
      </div>
    </form>
  </section>
</template>
