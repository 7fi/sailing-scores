<script setup lang="ts">
import type { PlannedRegatta, PlannedWeekend } from '~~/shared/types/lineup'
import { eventDates, weekday } from '~~/shared/utils/calendar'
import { dateRange } from '~~/shared/utils/format'
import type { LineupProblem } from '~~/shared/utils/planWeekend'
import { reportLabel, standingLabel } from '~~/shared/utils/schedule'
import { addDays } from '~~/shared/utils/weekend'
import { useHubSeason } from '~/services/hub'

/** The season's regattas by weekend for the team's managers: what's coming, when to drop by, how each lineup stands, and who can sail. */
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
const note = (r: PlannedRegatta) => (r.off ? ((r.standing && standingLabel(r.standing)) ?? 'Called off') : r.going ? null : r.standing?.standing === 'alternate' ? 'Alternate' : 'Hosting')
const lineup = (r: PlannedRegatta) => (r.changed ? 'Changes not published' : r.published ? 'Published' : r.filled ? 'Not published' : null)

const problemText = (p: LineupProblem) =>
  p.what === 'twice' ? `${p.name} is also in the lineup for ${p.title}` : p.what === 'cant' ? `${p.name} can't come${p.reason ? ` (${p.reason})` : ''}` : `${p.name} isn't on the team any more`
const dropSoon = (r: PlannedRegatta) => {
  const d = deadline(r)
  return r.going && r.filled < r.seats && d && d <= addDays(hub.value.today, SOON) ? d : null
}

/** Everyone who hasn't said they can't. */
const most = (w: PlannedWeekend) => w.free.length + w.unknown.length
const tooFew = (w: PlannedWeekend) => w.needed.seats > most(w)
const people = (n: number) => (n === 1 ? '1 sailor' : `${n} sailors`)
const groups = (w: PlannedWeekend) =>
  [
    { label: "Can't come", people: w.cant },
    { label: 'Free', people: w.free },
    { label: 'No answer', people: w.unknown },
  ].filter((g) => g.people.length)
const opened = ref<string | null>(null)

// The page may get here before the plan does, and then has nothing to scroll to.
onMounted(() => watch(plan, async (p) => {
  if (!p || !route.hash) return
  await nextTick()
  document.getElementById(route.hash.slice(1))?.scrollIntoView()
}, { immediate: true, once: true }))
</script>

<template>
  <p v-if="error" class="text-[13px] text-red-700">Could not load the season. Reload the page to try again.</p>
  <div v-else-if="plan">
    <SeasonPicker v-if="plan.season && plan.seasons.length > 1" class="mb-2" :seasons="plan.seasons" :current="plan.season" :to="(s) => `${base}?view=season&season=${s}`" />
    <p v-if="!plan.weekends.length" class="rounded border border-slate-200 bg-surface px-2 py-3 text-center text-[13px] text-slate-500">No regattas coming up.</p>
    <table v-else class="w-full border border-slate-200 bg-surface text-[13px] leading-5">
      <thead class="bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
        <tr>
          <th scope="col" class="px-2 py-1">Regatta</th>
          <th scope="col" class="hidden px-2 py-1 md:table-cell">Report</th>
          <th scope="col" class="hidden px-2 py-1 whitespace-nowrap sm:table-cell">Drop by</th>
          <th scope="col" class="w-px px-2 py-1 whitespace-nowrap">Lineup</th>
        </tr>
      </thead>
      <tbody v-for="w in plan.weekends" :id="w.saturday" :key="w.saturday" class="scroll-mt-2 border-t border-slate-300">
        <tr class="bg-slate-50">
          <th scope="rowgroup" colspan="4" class="px-2 py-1 text-left font-normal">
            <div class="flex flex-wrap items-baseline gap-x-3">
              <span class="font-semibold">{{ dates(w) }}</span>
              <span v-if="w.needed.seats" :class="tooFew(w) ? 'font-medium text-amber-800' : 'text-slate-600'">
                {{ w.needed.seats }} {{ w.needed.seats === 1 ? 'seat' : 'seats' }}{{ w.needed.day ? ` on ${DAY[weekday(w.needed.day)]}` : '' }}{{ tooFew(w) ? `, but only ${people(most(w))} who might come` : '' }}
              </span>
              <button type="button" class="btn-link" :aria-expanded="opened === w.saturday" @click="opened = opened === w.saturday ? null : w.saturday">
                {{ [w.free.length && `${w.free.length} free`, w.cant.length && `${w.cant.length} can't`, w.unknown.length && `${w.unknown.length} no answer`].filter(Boolean).join(', ') }}
              </button>
            </div>
            <div v-if="opened === w.saturday" class="mt-0.5 space-y-0.5">
              <p v-for="g in groups(w)" :key="g.label">
                <span class="font-medium">{{ g.label }}:</span>{{ ' ' }}
                <template v-for="(p, i) in g.people" :key="p.key">{{ i ? ', ' : '' }}<NuxtLink :to="`${base}/weekends?person=${p.key}`">{{ p.name }}</NuxtLink>{{ 'reason' in p && p.reason ? ` (${p.reason})` : '' }}</template>
              </p>
              <p class="text-xs text-slate-500">Choose a name to answer for them.</p>
            </div>
          </th>
        </tr>
        <tr v-for="r in w.regattas" :key="r.eventId" class="border-t border-slate-200 align-top">
          <td class="px-2 py-1">
            <NuxtLink :to="`${base}/events/${r.eventId}`" class="font-medium" :class="{ 'line-through': r.off }">{{ r.regatta.name }}</NuxtLink>
            <span v-if="note(r)" class="ml-1.5 whitespace-nowrap" :class="r.off ? 'font-medium' : 'text-slate-500'">{{ note(r) }}</span>
            <span v-if="days(w, r) || about(r)" class="block text-xs text-slate-500">{{ [days(w, r), about(r)].filter(Boolean).join(' · ') }}</span>
            <span v-if="report(r)" class="block text-xs text-slate-500 md:hidden">Report {{ report(r) }}</span>
            <span v-if="deadline(r)" class="block text-xs text-slate-500 sm:hidden">Drop by {{ short(deadline(r)!) }}</span>
            <ul v-if="r.problems.length || dropSoon(r)" class="text-xs font-medium text-amber-800">
              <li v-for="p in r.problems" :key="problemText(p)">{{ problemText(p) }}.</li>
              <li v-if="dropSoon(r)">
                Not a full lineup, and {{ dropSoon(r) === hub.today ? 'today is' : `${short(dropSoon(r)!)} is` }} the last day to drop out.
                <a v-if="r.scheduleUrl" :href="r.scheduleUrl" target="_blank" rel="noopener">See the schedule</a>
              </li>
            </ul>
          </td>
          <td class="hidden px-2 py-1 text-slate-600 md:table-cell">{{ report(r) }}</td>
          <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 tabular-nums sm:table-cell">{{ deadline(r) ? short(deadline(r)!) : '' }}</td>
          <td class="px-2 py-1 whitespace-nowrap">
            <template v-if="r.going">
              <span class="tabular-nums" :class="r.filled === r.seats ? 'font-medium' : r.filled ? '' : 'text-slate-500'">{{ r.filled }} of {{ r.seats }}</span>
              <span v-if="lineup(r)" class="block text-xs text-slate-500">{{ lineup(r) }}</span>
            </template>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="plan.weekends.length" class="mt-1.5 text-xs text-slate-500">
      The site can't drop a regatta for you: that's done with whoever keeps its schedule, and it shows here once the schedule says so.
    </p>
  </div>
</template>
