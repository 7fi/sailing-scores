<script setup lang="ts">
import type { HubCar, HubEventDetails, HubPerson, HubRides } from '~~/shared/types/hub'
import type { HubCarChangeInput, HubCarInput } from '~~/shared/validation/schemas'
import { carTitle, extraDays, leavesOn, placeOf } from '~~/shared/utils/cars'
import { dayLabel } from '~~/shared/utils/format'
import { MAX_CAR_SEATS, MAX_DAYS_EARLY } from '~~/shared/validation/constants'
import { addCar, updateCar } from '~/services/hub'

/** Add a car to an event, or change one. Sailors add their own; managers anyone's, or one that's nobody's. */
const props = defineProps<{
  event: HubEventDetails
  car?: HubCar
  /** People on the roster. */
  roster: HubPerson[]
  /** Those of them who haven't said they're not going, who can drive. */
  coming: HubPerson[]
}>()
const emit = defineEmits<{ saved: [rides: HubRides]; cancel: [] }>()
const { data: hub, team } = useHub()
const me = useMe()
const myself = computed(() => props.roster.find((p) => p.userId === me.value.user?.id))

const NOBODY = ''
const OUTSIDE = 'outside'
const c = props.car
const mine = props.coming.find((p) => p.userId === me.value.user?.id)?.key ?? NOBODY
const form = reactive({
  owner: c ? (c.owner?.key ?? NOBODY) : mine,
  name: c?.name ?? '',
  driver: c ? (c.driver?.key ?? (c.driverName ? OUTSIDE : NOBODY)) : mine,
  driverName: c?.driverName ?? '',
  seats: (c?.seats ?? 4) as number | '',
  leavesDay: c?.leavesDay ?? 0,
  leavesAt: c?.leavesAt ?? '',
  leavesFrom: c?.leavesFrom ?? '',
  note: c?.note ?? '',
})
// Whoever's car it is drives it, until someone else is chosen.
watch(
  () => form.owner,
  (key, before) => {
    if (form.driver === before) form.driver = props.coming.some((p) => p.key === key) ? key : NOBODY
  },
)

const days = computed(() => {
  const last = Math.max(extraDays(props.event), form.leavesDay)
  return Array.from({ length: last + MAX_DAYS_EARLY + 1 }, (_, i) => i - MAX_DAYS_EARLY).map((n) => ({
    n,
    label: `${dayLabel(leavesOn(props.event, n))}${n === -1 ? ' (the day before)' : ''}`,
  }))
})
const label = (p: HubPerson) => (p.key === myself.value?.key ? `${p.name} (you)` : p.name)
/** People other than you, after you. */
const listed = (people: HubPerson[]) => people.toSorted((a, b) => Number(b.key === myself.value?.key) - Number(a.key === myself.value?.key))
/** The car the driver gives up a place in. */
const leaves = computed(() => {
  const now = placeOf(props.event.rides, form.driver)
  return now && now !== 'own' && now.car !== c?.id ? props.event.rides.cars.find((x) => x.id === now.car) : undefined
})

const input = (): HubCarInput => ({
  owner: form.owner || null,
  name: form.owner ? null : form.name.trim() || null,
  driver: form.driver && form.driver !== OUTSIDE ? form.driver : null,
  driverName: form.driver === OUTSIDE ? form.driverName.trim() || null : null,
  seats: form.seats === '' ? -1 : form.seats,
  leavesDay: form.leavesDay,
  leavesAt: form.leavesAt || null,
  leavesFrom: form.leavesFrom.trim() || null,
  note: form.note.trim() || null,
})
const before = input()
const { pending, errors, run } = useAction()
async function save() {
  await run(async () => {
    const now = input()
    if (!c) return emit('saved', await addCar(team.value, props.event.id, now))
    const changes = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== before[k as keyof HubCarInput])) as HubCarChangeInput
    if (Object.keys(changes).length) emit('saved', await updateCar(team.value, props.event.id, c.id, changes))
    else emit('cancel')
  })
}
</script>

<template>
  <form class="space-y-2 bg-surface p-2" @submit.prevent="save">
    <div class="flex flex-wrap gap-2">
      <label v-if="hub.manager" class="min-w-0">
        <span class="field-label">Whose car</span>
        <select v-model="form.owner" class="input w-44 max-w-full">
          <option :value="NOBODY">Nobody's (rental, van)</option>
          <option v-for="p in listed(roster)" :key="p.key" :value="p.key">{{ label(p) }}</option>
        </select>
      </label>
      <label v-if="hub.manager && !form.owner" class="min-w-36 flex-1">
        <span class="field-label">Called</span>
        <input v-model="form.name" required maxlength="80" placeholder="Rental van" class="input w-full" />
      </label>
      <label class="min-w-0">
        <span class="field-label">Driver</span>
        <select v-model="form.driver" class="input w-44 max-w-full">
          <option :value="NOBODY">No driver yet</option>
          <option v-for="p in listed(coming)" :key="p.key" :value="p.key">{{ label(p) }}</option>
          <option :value="OUTSIDE">Someone not on the roster…</option>
        </select>
      </label>
      <label v-if="form.driver === OUTSIDE" class="min-w-36 flex-1">
        <span class="field-label">Who</span>
        <input v-model="form.driverName" required maxlength="80" placeholder="Ann's mother" class="input w-full" />
      </label>
      <label>
        <span class="field-label">Passenger seats</span>
        <input v-model.number="form.seats" type="number" inputmode="numeric" required min="0" :max="MAX_CAR_SEATS" class="input w-20" />
      </label>
    </div>
    <div class="flex flex-wrap gap-2">
      <label>
        <span class="field-label">Leaves</span>
        <select v-model="form.leavesDay" class="input">
          <option v-for="d in days" :key="d.n" :value="d.n">{{ d.label }}</option>
        </select>
      </label>
      <label>
        <span class="field-label">At</span>
        <input v-model="form.leavesAt" type="time" class="input" />
      </label>
      <label class="min-w-36 flex-1">
        <span class="field-label">From</span>
        <input v-model="form.leavesFrom" maxlength="255" class="input w-full" />
      </label>
    </div>
    <label class="block">
      <span class="field-label">Note</span>
      <input v-model="form.note" maxlength="500" class="input w-full" />
    </label>
    <p v-if="leaves" class="text-[13px] text-amber-700">
      <template v-if="form.driver === myself?.key">You give up your place in {{ carTitle(leaves) }}.</template>
      <template v-else-if="hub.manager">They give up their place in {{ carTitle(leaves) }}.</template>
      <template v-else>They already have a place in {{ carTitle(leaves) }}, so they'd have to leave that first.</template>
    </p>
    <FormErrors :errors="errors" />
    <div class="flex gap-1.5">
      <button type="submit" class="btn btn-primary" :disabled="pending">{{ car ? 'Save' : 'Add' }}</button>
      <button type="button" class="btn" @click="emit('cancel')">Cancel</button>
    </div>
  </form>
</template>
