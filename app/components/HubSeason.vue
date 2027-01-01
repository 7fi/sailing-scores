<script setup lang="ts">
import type { PlannedRegatta, PlannedWeekend } from '~~/shared/types/lineup'
import { eventDates, weekday } from '~~/shared/utils/calendar'
import { dateRange } from '~~/shared/utils/format'
import { boatsOf, RESERVE, seatPlace } from '~~/shared/utils/lineup'
import { reportLabel, standingLabel } from '~~/shared/utils/schedule'
import { addDays } from '~~/shared/utils/weekend'
import { useHubSeason } from '~/services/hub'
import { nameList } from '~/utils/teamRacing'

/**
 * The season's regattas by weekend for the team's managers: what's coming, when to drop by, who sails where in the lineups as
 * they stand, and who isn't sailing.
 */
const { data: hub, team, base, onUpdate } = useHub()
const route = useRoute()
const asked = computed(() => (typeof route.query.season === 'string' ? route.query.season : undefined))
const { data: plan, error, refresh } = useHubSeason(team, asked)
onUpdate((e) => {
  if (e.type === 'events' || e.type === 'lineup' || e.type === 'weekends' || e.type === 'ready') refresh()
})

/** A drop deadline this many days ahead is close enough to say so where nobody has filled the lineup. */
const SOON = 14
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const dates = (w: PlannedWeekend) => dateRange(w.saturday, addDays(w.saturday, 1))
/** Which days, when a regatta isn't on both the Saturday and the Sunday. */
const days = (w: PlannedWeekend, r: PlannedRegatta) => {
  const { startDate, endDate } = r.regatta
  if (startDate === w.saturday && endDate === addDays(w.saturday, 1)) return null
  return startDate === endDate ? DAY[weekday(startDate)]! : eventDates(r.regatta)
}
/** What it is, beyond what its name says. */
const about = (r: PlannedRegatta) =>
  [
    r.shape.teams > 1 ? `${r.shape.teams} ${r.shape.racing === 'team' ? 'teams' : 'boats'}` : null,
    r.regatta.participant === 'women' && !/wom[ae]n/i.test(r.regatta.name) ? "Women's" : null,
    r.shape.racing === 'team' && !/team/i.test(r.regatta.name) ? 'Team racing' : null,
    r.regatta.boatClass ?? r.boats,
  ].filter(Boolean).join(' · ')
const report = (r: PlannedRegatta) => (r.standing && !r.off ? reportLabel(r.standing, r.regatta) : null)
const deadline = (r: PlannedRegatta) => (r.standing?.dropDeadline && !r.off && r.standing.dropDeadline >= hub.value.today ? r.standing.dropDeadline : null)
const short = (date: string) => dateRange(date, date)
const details = (w: PlannedWeekend, r: PlannedRegatta) =>
  [days(w, r), about(r), report(r) && `Report ${report(r)}`, deadline(r) && `Drop by ${short(deadline(r)!)}`].filter(Boolean).join(' · ')
const note = (r: PlannedRegatta) => (r.off ? ((r.standing && standingLabel(r.standing)) ?? 'Called off') : r.going ? null : r.standing?.standing === 'alternate' ? 'Alternate' : 'Hosting')
const lineup = (r: PlannedRegatta) => (r.changed ? 'Changes not published' : r.published ? 'Published' : r.filled ? 'Not published' : null)

const dropSoon = (r: PlannedRegatta) => {
  const d = deadline(r)
  return r.going && r.filled < r.seats && d && d <= addDays(hub.value.today, SOON) ? d : null
}

// ---------------------------------------------------------------- who is where
interface Shown { name: string; empty?: boolean; trouble?: boolean }
/** A lineup by boat, with its empty seats, and the reserves. Nothing until someone is in it. */
function boats(r: PlannedRegatta) {
  if (!r.placed.length) return []
  const trouble = new Set(r.problems.map((p) => p.key))
  const shown = ({ key, name }: { key: string; name: string }): Shown => ({ name, trouble: trouble.has(key) })
  const at = new Map(r.placed.map((p) => [p.place, p.person]))
  const several = r.shape.teams > 1
  const sailing = boatsOf(r.shape).map((b) => ({
    key: `${b.team}${b.division}`,
    division: r.shape.racing === 'fleet' && r.shape.divisions > 1 ? b.division : null,
    label: r.shape.racing === 'team' ? `${several ? b.team : ''}${b.division}` : several ? String(b.team) : null,
    people: b.seats.map((s): Shown => (at.has(seatPlace(s)) ? shown(at.get(seatPlace(s))!) : { name: `no ${s.role}`, empty: true })),
  }))
  const reserves = r.placed.filter((p) => p.place === RESERVE).map((p) => shown(p.person))
  return [...sailing, ...(reserves.length ? [{ key: RESERVE, division: null, label: reserves.length > 1 ? 'Reserves' : 'Reserve', people: reserves }] : [])]
}

const total = (w: PlannedWeekend) => {
  const going = w.regattas.filter((r) => r.going)
  const sum = (of: 'filled' | 'seats') => going.reduce((n, r) => n + r[of], 0)
  return { filled: sum('filled'), seats: sum('seats') }
}
/** Everyone who hasn't said they can't. */
const most = (w: PlannedWeekend) => w.free.length + w.unknown.length
const tooFew = (w: PlannedWeekend) => w.needed.seats > most(w)
const people = (n: number) => (n === 1 ? '1 sailor' : `${n} sailors`)

/** The team's sailors without a place that weekend, by what they said. */
const ashore = (w: PlannedWeekend) => {
  const sailing = new Set(w.regattas.filter((r) => !r.off).flatMap((r) => r.placed.map((p) => p.person.key)))
  const groups = [
    { label: 'Free', short: 'free', people: w.free },
    { label: 'No answer', short: 'no answer', people: w.unknown },
    { label: "Can't come", short: "can't", people: w.cant },
  ]
  return groups.map((g) => ({ ...g, people: g.people.filter((p) => !sailing.has(p.key)) })).filter((g) => g.people.length)
}
const count = (groups: ReturnType<typeof ashore>) => groups.reduce((n, g) => n + g.people.length, 0)
/** Open once someone has started on the weekend, unless it was opened or closed by hand. */
const byHand = ref<Record<string, boolean>>({})
const isOpen = (w: PlannedWeekend) => byHand.value[w.saturday] ?? w.regattas.some((r) => r.placed.length > 0)

// The page may get here before the plan does, and then has nothing to scroll to.
const shown = ref(false)
onMounted(() => watch([plan, () => route.hash], async () => {
  if (shown.value || !plan.value || !route.hash) return
  shown.value = true
  await nextTick()
  document.getElementById(route.hash.slice(1))?.scrollIntoView()
}, { immediate: true }))
</script>

<template>
  <p v-if="error" class="text-ui text-red-700">Could not load the season. Reload the page to try again.</p>
  <div v-else-if="plan">
    <SeasonPicker v-if="plan.season && plan.seasons.length > 1" class="mb-2" :seasons="plan.seasons" :current="plan.season" :to="(s) => `${base}?view=season&season=${s}`" />
    <p v-if="!plan.weekends.length" class="rounded border border-slate-200 bg-surface px-2 py-3 text-center text-ui text-slate-500">No regattas coming up.</p>
    <div v-else class="space-y-3 text-ui leading-5">
      <section v-for="w in plan.weekends" :id="w.saturday" :key="w.saturday" class="scroll-mt-14 rounded border border-slate-200 bg-surface">
        <div class="flex flex-wrap items-baseline gap-x-3 rounded-t bg-slate-50 px-2 py-1">
          <h3 class="font-semibold">{{ dates(w) }}</h3>
          <span v-if="total(w).seats" class="text-slate-600">{{ total(w).filled }} of {{ total(w).seats }} {{ total(w).seats === 1 ? 'seat' : 'seats' }} filled</span>
          <span v-if="tooFew(w)" class="font-medium text-amber-800">
            Only {{ people(most(w)) }} might come{{ w.needed.day ? `, and ${DAY[weekday(w.needed.day)]} needs ${w.needed.seats}` : '' }}
          </span>
        </div>
        <ul class="divide-y divide-slate-200 border-t border-slate-200">
          <li v-for="r in w.regattas" :key="r.eventId" class="grid gap-x-4 gap-y-1 px-2 py-1.5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <div class="flex min-w-0 items-start gap-3">
              <div class="min-w-0 flex-1">
                <NuxtLink :to="`${base}/events/${r.eventId}`" class="font-medium" :class="{ 'line-through': r.off }">{{ r.regatta.name }}</NuxtLink>
                <span v-if="note(r)" class="ml-1.5 whitespace-nowrap" :class="r.off ? 'font-medium' : 'text-slate-500'">{{ note(r) }}</span>
                <span v-if="details(w, r)" class="block text-xs text-slate-500">{{ details(w, r) }}</span>
              </div>
              <p v-if="r.going" class="shrink-0 text-right">
                <span class="tabular-nums" :class="r.filled === r.seats ? 'font-medium' : r.filled ? '' : 'text-slate-500'">{{ r.filled }} of {{ r.seats }}</span>
                <span v-if="lineup(r)" class="block text-xs text-slate-500">{{ lineup(r) }}</span>
              </p>
            </div>
            <ul v-if="r.placed.length" class="grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-4 lg:max-xl:grid-cols-3">
              <li v-for="b in boats(r)" :key="b.key" class="flex min-w-0 gap-1.5">
                <DivisionTag v-if="b.division" :division="b.division" class="mt-0.5" />
                <span v-if="b.label" class="shrink-0 text-slate-500 tabular-nums">{{ b.label }}</span>
                <ul class="min-w-0">
                  <li v-for="(p, i) in b.people" :key="i" class="truncate" :class="p.empty ? 'text-slate-500' : p.trouble ? 'font-medium text-amber-800' : ''" :title="p.empty ? undefined : p.name">{{ p.name }}</li>
                </ul>
              </li>
            </ul>
            <ul v-if="r.problems.length || dropSoon(r)" class="text-xs font-medium text-amber-800 md:col-span-2">
              <li v-for="[trouble, of] in Map.groupBy(r.problems, (p) => p.trouble)" :key="trouble">{{ nameList(of.map((p) => p.name)) }}: {{ trouble }}</li>
              <li v-if="dropSoon(r)">
                Not a full lineup, and {{ dropSoon(r) === hub.today ? 'today is' : `${short(dropSoon(r)!)} is` }} the last day to drop out.
                <a v-if="r.scheduleUrl" :href="r.scheduleUrl" target="_blank" rel="noopener">See the schedule</a>
              </li>
            </ul>
          </li>
        </ul>
        <div v-if="count(ashore(w))" class="border-t border-slate-200 px-2 py-1.5">
          <button type="button" class="btn-link" :aria-expanded="isOpen(w)" @click="byHand[w.saturday] = !isOpen(w)">
            Not sailing: {{ ashore(w).length === 1 && ashore(w)[0]!.short === 'no answer' ? count(ashore(w)) : ashore(w).map((g) => `${g.people.length} ${g.short}`).join(', ') }}
          </button>
          <template v-if="isOpen(w)">
            <p v-for="g in ashore(w)" :key="g.label">
              <template v-if="ashore(w).length > 1 || g.short !== 'no answer'"><span class="font-medium">{{ g.label }}:</span>{{ ' ' }}</template>
              <template v-for="(p, i) in g.people" :key="p.key">{{ i ? ', ' : '' }}<NuxtLink :to="`${base}/weekends?person=${p.key}`" class="whitespace-nowrap">{{ p.name }}</NuxtLink>{{ 'reason' in p && p.reason ? ` (${p.reason})` : '' }}</template>
            </p>
          </template>
        </div>
      </section>
    </div>
    <p v-if="plan.weekends.length" class="mt-1.5 text-xs text-slate-500">
      Choose a name under "Not sailing" to say for them which weekends they can't make. The site can't drop a regatta for you: that's done with whoever keeps its schedule, and it shows here once the schedule says so.
    </p>
  </div>
</template>
