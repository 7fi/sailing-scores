<script setup lang="ts">
import type { HubCar, HubEarlierCars, HubEventDetails, HubPerson, HubRides } from '~~/shared/types/hub'
import { carTitle, leavesOn, moveRide, placeOf, seatsLeft, type RidePlace } from '~~/shared/utils/cars'
import { eventDates, timeLabel } from '~~/shared/utils/calendar'
import { dayLabel } from '~~/shared/utils/format'
import { copyCars, fetchEarlierCars, moveInCars, removeCar } from '~/services/hub'

/**
 * An event's cars and who rides in them. Where everyone picks their own seat, a button on each car takes one or
 * leaves it. Managers drag people between the cars and the lists beside them, or click a name and then a place. For a
 * regatta they can start before anyone has turned cars on.
 */
const props = defineProps<{ event: HubEventDetails }>()
const emit = defineEmits<{ rides: [rides: HubRides]; refresh: [] }>()
const { data: hub, team } = useHub()
const me = useMe()

const over = computed(() => props.event.endDate < hub.value.today)
const picks = computed(() => props.event.cars === 'pick')
const canMove = computed(() => hub.value.manager && !over.value)
const roster = computed(() => (props.event.everyone ? hub.value.people : [...props.event.roster, ...props.event.drafted]))
/** Nobody has started with cars. */
const off = computed(() => props.event.cars === 'off')
const isGoing = (p: HubPerson) => props.event.answers[p.key] !== 'not_going'
const coming = computed(() => roster.value.filter(isGoing))
/** The viewer, if they're on the roster and haven't said they're not going. */
const myself = computed(() => coming.value.find((p) => p.userId === me.value.user?.id))
const isMe = (p: HubPerson) => p.userId === me.value.user?.id

// ---------------------------------------------------------------- moving people
// A move shows at once and saves in the background, one at a time and in order.
const moves = ref<{ person: HubPerson; to: RidePlace }[]>([])
const rides = computed(() =>
  moves.value.reduce((now, m) => {
    const next = moveRide(now, m.person, m.to)
    return typeof next === 'string' ? now : next
  }, props.event.rides),
)
const action = useAction()
async function move(person: HubPerson, to: RidePlace) {
  moves.value = [...moves.value, { person, to }]
  if (moves.value.length > 1) return
  const saved = await action.run(async () => {
    while (moves.value.length) {
      const [next] = moves.value
      emit('rides', await moveInCars(team.value, props.event.id, { person: next!.person.key, to: next!.to }))
      moves.value = moves.value.slice(1)
    }
  })
  // After a failure, the moves behind it may not make sense any more, and the cars aren't as they looked.
  moves.value = []
  if (!saved) emit('refresh')
}

const placed = computed(() => new Map(roster.value.map((p) => [p.key, placeOf(rides.value, p.key)])))
const waiting = computed(() => coming.value.filter((p) => !placed.value.get(p.key)))
const notGoing = computed(() => roster.value.filter((p) => !isGoing(p)))
const free = computed(() => rides.value.cars.reduce((n, c) => n + seatsLeft(c), 0))

const root = useTemplateRef<HTMLElement>('root')
/** Places are "12" for a seat in car 12, "12:drives", "own", or "none" for back among those without a seat. */
const { held, dragging, over: under, at, press, pick, place, cancel, blockScroll } = usePersonDrag(root, (person, where) => {
  if (where === 'own' || where === 'none') {
    const to = where === 'own' ? 'own' : null
    if ((placed.value.get(person.key) ?? null) !== to) move(person, to)
    return
  }
  const [id, drives] = where.split(':')
  const to = { car: Number(id), drives: !!drives }
  const now = placed.value.get(person.key)
  // Dropped anywhere on the car they drive, they go on driving it.
  if (now && now !== 'own' && now.car === to.car && (now.drives === to.drives || (now.drives && dragged))) return
  move(person, to)
})
/** Whoever was clicked and waits for a place. Not while dragging: buttons coming up would move the places about. */
const clicked = computed(() => (dragging.value ? null : held.value))
let dragged = false
watch(dragging, (on) => on && (dragged = true))
watch(held, (p) => p && !dragging.value && (dragged = false))

// ---------------------------------------------------------------- the viewer's own place
const mine = computed(() => (myself.value ? placeOf(rides.value, myself.value.key) : null))
const myCar = computed(() => (mine.value && mine.value !== 'own' ? rides.value.cars.find((c) => c.id === (mine.value as { car: number }).car) : undefined))
const drivesMine = computed(() => !!mine.value && mine.value !== 'own' && mine.value.drives)
const ownsCar = computed(() => !!myself.value && rides.value.cars.some((c) => c.owner?.key === myself.value!.key))
const leaving = (car: HubCar) =>
  [dayLabel(leavesOn(props.event, car.leavesDay)) + (car.leavesAt ? `, ${timeLabel(car.leavesAt)}` : ''), car.leavesFrom && `from ${car.leavesFrom}`].filter(Boolean).join(' ')

// ---------------------------------------------------------------- the cars themselves
const canChange = (car: HubCar) => !over.value && (hub.value.manager || (!!myself.value && car.owner?.key === myself.value.key))
/** The car being changed, or 'new'. */
const editing = ref<number | 'new' | null>(null)
function saved(now: HubRides) {
  editing.value = null
  emit('rides', now)
}
async function remove(car: HubCar) {
  const names = car.riders.map((p) => p.name)
  const loses = names.length ? ` ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]} will need another seat.` : ''
  if (!confirm(`Remove ${carTitle(car)}?${loses}`)) return
  if (!(await action.run(async () => emit('rides', await removeCar(team.value, props.event.id, car.id, car.riders.length))))) emit('refresh')
}
/** Why a car may not be coming after all. */
function problem(car: HubCar) {
  if (!car.owner || car.driver || car.driverName) return null
  if (!roster.value.some((p) => p.key === car.owner!.key)) return `${car.owner.name} isn't on the roster any more.`
  return isGoing(car.owner) ? null : `${car.owner.name} said they're not going.`
}

// ---------------------------------------------------------------- copying (managers)
const earlier = ref<HubEarlierCars[] | null>(null)
const copying = reactive({ from: 0, people: false })
const copied = ref('')
async function startCopying() {
  copied.value = ''
  await action.run(async () => {
    earlier.value = (await fetchEarlierCars(team.value, props.event.id)).events
    copying.from = earlier.value[0]?.id ?? 0
    copying.people = !picks.value
  })
}
async function copy() {
  await action.run(async () => {
    const { rides: now, added, left } = await copyCars(team.value, props.event.id, copying.from, copying.people)
    emit('rides', now)
    earlier.value = null
    copied.value = `Added ${added} ${added === 1 ? 'car' : 'cars'}.${left.length ? ` Left out ${left.join(', ')}: already here, or its owner isn't coming.` : ''}`
  })
}

const PERSON = 'cursor-grab touch-manipulation text-left select-none [-webkit-touch-callout:none] hover:underline'
</script>

<template>
  <section ref="root" @touchmove="blockScroll">
    <SectionHeading>
      Cars <span v-if="rides.cars.length" class="font-normal normal-case">{{ rides.cars.length }}</span>
      <span v-if="rides.cars.length" class="font-normal normal-case">{{ free }} {{ free === 1 ? 'seat' : 'seats' }} left<template v-if="waiting.length">, {{ waiting.length }} still {{ waiting.length === 1 ? 'needs' : 'need' }} one</template></span>
    </SectionHeading>

    <div v-if="myself && !over && !off" class="mb-1.5 flex flex-wrap items-baseline gap-x-2 text-ui">
      <template v-if="myCar">
        <p>
          You {{ drivesMine ? 'drive' : 'ride in' }} <span class="font-semibold">{{ drivesMine && myCar.owner?.key === myself.key ? 'your car' : carTitle(myCar) }}</span
          >, leaving {{ leaving(myCar) }}.
        </p>
      </template>
      <template v-else-if="mine === 'own'">
        <p>You're getting there another way.</p>
        <button type="button" class="btn-link" @click="move(myself, null)">I need a seat after all</button>
      </template>
      <template v-else>
        <p class="font-medium text-amber-700">You don't have a seat yet.</p>
        <button type="button" class="btn" @click="move(myself, 'own')">I don't need a ride</button>
      </template>
    </div>

    <div class="grid items-start gap-x-6 gap-y-3" :class="{ 'sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]': !off }">
      <div class="min-w-0">
        <ul v-if="rides.cars.length || editing === 'new'" class="divide-y divide-slate-200 rounded border border-slate-200 bg-surface text-ui leading-5">
          <li
            v-for="car in rides.cars"
            :key="car.id"
            :data-place="canMove && editing !== car.id ? car.id : undefined"
            :class="{ 'bg-navy-100': under === String(car.id), 'bg-navy-50': held && under !== String(car.id) }"
          >
            <HubCarForm v-if="editing === car.id" :event="event" :car="car" :roster="roster" :coming="coming" @saved="saved" @cancel="editing = null" />
            <div v-else class="px-2 py-1.5">
              <div class="flex items-start gap-x-2">
                <div class="min-w-0 flex-1">
                  <h3 class="font-semibold break-words">{{ carTitle(car) }}</h3>
                  <p class="break-words text-slate-600">Leaves {{ leaving(car) }}</p>
                </div>
                <div class="flex shrink-0 flex-col items-end gap-0.5">
                  <button v-if="clicked && canMove" type="button" class="btn" :disabled="!seatsLeft(car)" @click="place(String(car.id))">{{ seatsLeft(car) ? 'Put here' : 'Full' }}</button>
                  <template v-else-if="picks && myself && !over">
                    <button v-if="myCar?.id === car.id" type="button" class="btn" @click="move(myself, null)">{{ drivesMine ? "Don't drive" : 'Leave' }}</button>
                    <button v-else-if="seatsLeft(car)" type="button" class="btn btn-primary" @click="move(myself, { car: car.id, drives: false })">Take a seat</button>
                  </template>
                  <span class="text-xs whitespace-nowrap" :class="seatsLeft(car) ? 'text-slate-600' : 'text-slate-500'">{{ seatsLeft(car) ? `${seatsLeft(car)} of ${car.seats} left` : car.seats ? 'Full' : 'No seats' }}</span>
                </div>
              </div>
              <!-- No wider than it reads, so that someone dropped on the middle of a car gets a seat and not the wheel. -->
              <div
                class="-mx-1 flex w-fit max-w-full flex-wrap items-baseline gap-x-1.5 px-1"
                :data-place="canMove ? `${car.id}:drives` : undefined"
                :class="{ 'bg-navy-100': under === `${car.id}:drives` }"
              >
                <span class="text-slate-500">Driver</span>
                <template v-for="p in car.driver ? [car.driver] : []" :key="p.key">
                  <button
                    v-if="canMove"
                    type="button"
                    class="max-w-full truncate"
                    :class="[PERSON, { 'font-semibold': isMe(p), 'underline': held?.key === p.key, 'opacity-40': dragging && held?.key === p.key }]"
                    :aria-pressed="held?.key === p.key"
                    @pointerdown="(e) => press(e, p)"
                    @click="held && held.key !== p.key ? place(`${car.id}:drives`) : pick(p)"
                  >
                    {{ p.name }}
                  </button>
                  <span v-else class="min-w-0 break-words" :class="{ 'font-semibold': isMe(p) }">{{ p.name }}</span>
                  <button v-if="canMove" type="button" class="px-1 text-slate-400 hover:text-red-700" :aria-label="`Take ${p.name} out of the car`" @click="move(p, null)">×</button>
                </template>
                <template v-if="!car.driver">
                  <span v-if="car.driverName" class="min-w-0 break-words">{{ car.driverName }}</span>
                  <span v-else class="font-medium text-amber-700">none yet</span>
                  <button v-if="clicked && canMove" type="button" class="btn-link" @click="place(`${car.id}:drives`)">Let {{ clicked.name }} drive</button>
                  <button v-else-if="picks && myself && !over && !car.driverName" type="button" class="btn-link" @click="move(myself, { car: car.id, drives: true })">I'll drive it</button>
                </template>
              </div>
              <ul v-if="car.riders.length" class="flex flex-wrap gap-x-3">
                <li v-for="p in car.riders" :key="p.key" class="flex max-w-full min-w-0 items-baseline">
                  <button
                    v-if="canMove"
                    type="button"
                    class="min-w-0 truncate"
                    :class="[PERSON, { 'font-semibold': isMe(p), 'underline': held?.key === p.key, 'opacity-40': dragging && held?.key === p.key }]"
                    :aria-pressed="held?.key === p.key"
                    @pointerdown="(e) => press(e, p)"
                    @click="pick(p)"
                  >
                    {{ p.name }}
                  </button>
                  <span v-else class="min-w-0 truncate" :class="{ 'font-semibold': isMe(p) }">{{ p.name }}</span>
                  <button v-if="canMove" type="button" class="shrink-0 px-1 text-slate-400 hover:text-red-700" :aria-label="`Take ${p.name} out of the car`" @click="move(p, null)">×</button>
                </li>
              </ul>
              <p v-if="problem(car)" class="text-amber-700">{{ problem(car) }}</p>
              <p v-if="car.note" class="break-words text-slate-600">{{ car.note }}</p>
              <div v-if="canChange(car)" class="flex gap-3" :class="{ invisible: held }">
                <button type="button" class="btn-link" @click="editing = car.id">Edit</button>
                <button type="button" class="btn-link" :disabled="action.pending.value" @click="remove(car)">Remove</button>
              </div>
            </div>
          </li>
          <li v-if="editing === 'new'"><HubCarForm :event="event" :roster="roster" :coming="coming" @saved="saved" @cancel="editing = null" /></li>
        </ul>
        <p v-else class="text-ui text-slate-500">No cars yet.</p>

        <div v-if="!over && editing !== 'new'" class="mt-1.5 flex flex-wrap items-center gap-1.5">
          <button v-if="hub.manager || (myself && !ownsCar)" type="button" class="btn" @click="editing = 'new'">{{ hub.manager ? 'Add a car' : 'Add my car' }}</button>
          <button v-if="hub.manager && !earlier" type="button" class="btn" :disabled="action.pending.value" @click="startCopying">Copy from an earlier event</button>
        </div>
        <form v-if="earlier" class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-ui" @submit.prevent="copy">
          <template v-if="earlier.length">
            <select v-model="copying.from" class="input max-w-full" aria-label="Event to copy the cars of">
              <option v-for="e in earlier" :key="e.id" :value="e.id">{{ e.title }}, {{ eventDates(e) }} ({{ e.cars }} {{ e.cars === 1 ? 'car' : 'cars' }})</option>
            </select>
            <label class="flex items-center gap-1.5"><input v-model="copying.people" type="checkbox" /> and who rode in them</label>
          </template>
          <span v-else class="text-slate-500">No earlier event has cars.</span>
          <span class="flex gap-1.5">
            <button v-if="earlier.length" type="submit" class="btn btn-primary" :disabled="action.pending.value">Copy</button>
            <button type="button" class="btn" @click="earlier = null">Cancel</button>
          </span>
        </form>
        <p v-if="copied" role="status" class="mt-1 text-ui">{{ copied }}</p>
        <FormErrors :errors="action.errors.value" class="mt-1" />
        <p v-if="!off" class="mt-1 text-xs text-slate-500">
          {{ picks ? 'Everyone picks their own seat.' : "The team's managers decide who rides where." }}
          <template v-if="canMove"><span class="pointer-coarse:hidden">Drag people between the cars and the lists, or click</span><span class="hidden pointer-coarse:inline">Tap</span> a name and then a place.</template>
        </p>
      </div>

      <div v-if="!off" class="min-w-0 space-y-1.5 text-ui leading-5">
        <div
          v-for="g in [
            { key: 'none', label: 'No seat yet', people: waiting },
            { key: 'own', label: 'Getting there another way', people: rides.own },
          ]"
          :key="g.key"
          :data-place="canMove ? g.key : undefined"
          class="rounded border border-slate-200 bg-surface px-2 py-1"
          :class="{ 'bg-navy-100': under === g.key, 'bg-navy-50': held && under !== g.key }"
        >
          <div class="flex items-baseline gap-2">
            <h3 class="font-semibold">{{ g.label }} <span class="font-normal text-slate-500 tabular-nums">{{ g.people.length || '' }}</span></h3>
            <button v-if="clicked && canMove" type="button" class="btn-link ml-auto" @click="place(g.key)">Put here</button>
          </div>
          <ul v-if="g.people.length" class="columns-2 gap-x-4">
            <li v-for="p in g.people" :key="p.key" class="flex break-inside-avoid items-baseline gap-1">
              <button
                v-if="canMove"
                type="button"
                class="min-w-0 truncate text-navy-700"
                :class="[PERSON, { 'font-semibold underline': held?.key === p.key }]"
                :aria-pressed="held?.key === p.key"
                @pointerdown="(e) => press(e, p)"
                @click="pick(p)"
              >
                {{ p.name }}
              </button>
              <span v-else class="min-w-0 truncate" :class="{ 'font-semibold': isMe(p) }">{{ p.name }}</span>
            </li>
          </ul>
          <p v-else class="text-slate-500">{{ g.key === 'none' ? 'Everyone is sorted.' : 'Nobody.' }}</p>
        </div>
        <p v-if="notGoing.length" class="px-2 text-slate-500"><span class="font-medium">Not going:</span> {{ notGoing.map((p) => p.name).join(', ') }}</p>
      </div>
    </div>

    <!-- The name under the pointer while dragging. -->
    <div
      v-if="held && dragging"
      class="pointer-events-none fixed z-[1200] rounded border border-navy-500 bg-surface px-2 py-0.5 text-ui shadow-md"
      :style="{ left: `${at.x + 10}px`, top: `${at.y - 12}px` }"
    >
      {{ held.name }}
    </div>
    <p v-else-if="held" role="status" class="fixed inset-x-0 bottom-0 z-[1200] flex min-h-[var(--tabs)] flex-wrap items-center justify-center border-t border-brand-strong bg-brand px-3 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] text-center text-ui text-white">
      Choose a car for {{ held.name }}. <button type="button" class="ml-2 underline" @click="cancel">Cancel</button>
    </p>
  </section>
</template>
