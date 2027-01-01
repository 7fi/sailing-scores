<script setup lang="ts">
import type { HubEventDetails } from '~~/shared/types/hub'
import { HUB_EVENT_KINDS } from '~~/shared/validation/constants'
import { repeatDates, weekday } from '~~/shared/utils/calendar'
import { createHubEvent, updateHubEvent } from '~/services/hub'
import { hubEventKinds } from '~/utils/labels'

/** Add an event, or edit one. A regatta's name and dates come from the regatta, so only the team's details show. */
const props = defineProps<{ event?: HubEventDetails }>()
const emit = defineEmits<{ saved: [id: number]; cancel: [] }>()
const { data: hub, team } = useHub()

const e = props.event
const regatta = !!e?.regatta
type Kind = (typeof HUB_EVENT_KINDS)[number]
const form = reactive({
  kind: (e && !regatta ? e.kind : 'practice') as Kind,
  title: e?.title ?? 'Practice',
  startDate: e?.startDate ?? '',
  endDate: e?.endDate ?? '',
  startTime: e?.startTime ?? '',
  endTime: e?.endTime ?? '',
  location: e?.location ?? '',
  notes: e?.notes ?? '',
  asksRsvp: e?.asksRsvp ?? true,
  hasPairs: e?.hasPairs ?? true,
})
const cars = reactive({ on: !!e && e.cars !== 'off', by: (e?.cars === 'assigned' ? 'assigned' : 'pick') as 'pick' | 'assigned' })
const audience = ref({ everyone: e?.everyone ?? true, people: e?.roster.map((p) => p.key) ?? [] })

// A new event is named after its kind until someone types a name.
watch(
  () => form.kind,
  (kind, before) => {
    if (!form.title.trim() || form.title === hubEventKinds[before]) form.title = kind === 'other' ? '' : hubEventKinds[kind]!
  },
)
// The last day follows the first until it's set to a later one.
watch(
  () => form.startDate,
  (day, before) => {
    if (!form.endDate || form.endDate === before || form.endDate < day) form.endDate = day
  },
)

// ---------------------------------------------------------------- repeating (new events)
const repeats = ref(false)
const repeat = reactive({ weekdays: [] as number[], until: '' })
const DAYS = [1, 2, 3, 4, 5, 6, 0].map((n) => ({ n, label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][n]! }))
watch(repeats, (on) => {
  if (on && !repeat.weekdays.length && form.startDate) repeat.weekdays = [weekday(form.startDate)]
})
const count = computed(() =>
  repeats.value && form.startDate && repeat.until >= form.startDate && repeat.until.length === 10
    ? repeatDates(form.startDate, repeat.weekdays, repeat.until).length
    : null,
)

const { pending, errors, run } = useAction()
async function save() {
  const details = {
    startTime: form.startTime || null,
    endTime: form.endTime || null,
    location: form.location || null,
    notes: form.notes || null,
    cars: cars.on ? cars.by : ('off' as const),
    ...audience.value,
  }
  const own = { kind: form.kind, title: form.title, startDate: form.startDate, endDate: form.endDate || form.startDate, asksRsvp: form.asksRsvp, hasPairs: form.hasPairs, ...details }
  await run(async () => {
    if (e) {
      await updateHubEvent(team.value, e.id, regatta ? details : own)
      emit('saved', e.id)
    } else {
      const created = await createHubEvent(team.value, { ...own, repeat: repeats.value ? { ...repeat } : null })
      emit('saved', created.id)
    }
  })
}
</script>

<template>
  <form class="max-w-2xl space-y-2.5 rounded border border-slate-200 bg-surface p-2.5" @submit.prevent="save">
    <div v-if="!regatta" class="flex flex-wrap gap-2">
      <label>
        <span class="field-label">Kind</span>
        <select v-model="form.kind" class="input">
          <option v-for="k in HUB_EVENT_KINDS" :key="k" :value="k">{{ hubEventKinds[k] }}</option>
        </select>
      </label>
      <label class="min-w-48 flex-1">
        <span class="field-label">Name</span>
        <input v-model="form.title" required maxlength="160" class="input w-full" />
      </label>
    </div>
    <div class="flex flex-wrap gap-2">
      <template v-if="!regatta">
        <label>
          <span class="field-label">Date</span>
          <input v-model="form.startDate" type="date" required class="input" />
        </label>
        <label>
          <span class="field-label">Last day</span>
          <input v-model="form.endDate" type="date" :min="form.startDate" class="input" />
        </label>
      </template>
      <label>
        <span class="field-label">{{ regatta ? 'Meet at' : 'Starts' }}</span>
        <input v-model="form.startTime" type="time" class="input" />
      </label>
      <label v-if="!regatta">
        <span class="field-label">Ends</span>
        <input v-model="form.endTime" type="time" class="input" />
      </label>
      <label class="min-w-48 flex-1">
        <span class="field-label">{{ regatta ? 'Where to meet' : 'Where' }}</span>
        <input v-model="form.location" maxlength="255" class="input w-full" />
      </label>
    </div>
    <p v-if="!regatta" class="text-xs text-slate-500">Leave the times empty for an all-day event.</p>

    <div v-if="!event" class="text-ui">
      <label class="flex items-center gap-1.5"><input v-model="repeats" type="checkbox" /> Repeat every week</label>
      <div v-if="repeats" class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="flex flex-wrap gap-x-2.5">
          <label v-for="d in DAYS" :key="d.n" class="flex items-center gap-1"><input v-model="repeat.weekdays" type="checkbox" :value="d.n" /> {{ d.label }}</label>
        </span>
        <label class="flex items-center gap-1.5">until <input v-model="repeat.until" type="date" required :min="form.startDate" class="input" /></label>
        <span class="text-slate-500">{{ count ? `Adds ${count} ${count === 1 ? 'event' : 'events'}, each edited on its own.` : '' }}</span>
      </div>
    </div>

    <div v-if="!regatta && form.kind === 'practice'" class="space-y-0.5 text-ui">
      <label class="flex flex-wrap items-center gap-x-1.5"
        ><input v-model="form.asksRsvp" type="checkbox" /> Everyone on the roster has to RSVP
        <span class="text-slate-500">Coaches count as going unless they say otherwise.</span></label
      >
      <label class="flex flex-wrap items-center gap-x-1.5"
        ><input v-model="form.hasPairs" type="checkbox" /> Skipper/crew pairs <span class="text-slate-500">Turn off for singlehanded or keelboat practices.</span></label
      >
    </div>

    <div class="text-ui">
      <label class="flex flex-wrap items-center gap-x-1.5"
        ><input v-model="cars.on" type="checkbox" /> Cars <span class="text-slate-500">Who drives, and who rides with whom.</span></label
      >
      <div v-if="cars.on" class="mt-0.5 ml-5 flex flex-wrap gap-x-4" role="radiogroup" aria-label="Who fills the seats">
        <label class="flex items-center gap-1.5"><input v-model="cars.by" type="radio" name="cars-by" value="pick" /> Everyone picks their own seat</label>
        <label class="flex items-center gap-1.5"><input v-model="cars.by" type="radio" name="cars-by" value="assigned" /> Managers fill the seats</label>
      </div>
      <p v-else-if="event?.rides.cars.length || (event && event.cars !== 'off')" class="ml-5 text-slate-500">The cars are hidden until you turn this on again.</p>
    </div>

    <label class="block">
      <span class="field-label">Notes</span>
      <textarea v-model="form.notes" rows="4" maxlength="5000" class="input w-full" />
    </label>
    <div>
      <span class="field-label">Roster</span>
      <HubAudience v-model="audience" :labels="{ everyone: 'Everyone on the team', some: 'Only some people' }" :chosen="event?.roster" />
      <p v-if="regatta && !audience.everyone" class="mt-1 text-xs text-slate-500">Whoever is in the lineup goes too, so you don't need to add them here.</p>
    </div>
    <p v-if="event && !event.planning && hub.today <= event.startDate" class="text-xs text-slate-500">If you change the day, time or place, whoever is going hears about it on their phone right away.</p>
    <FormErrors :errors="errors" />
    <div class="flex gap-1.5">
      <button type="submit" class="btn btn-primary" :disabled="pending">{{ event ? 'Save' : 'Add' }}</button>
      <button type="button" class="btn" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
