<script setup lang="ts">
import type { HubRegattaOption } from '~~/shared/types/hub'
import { addMonths, isMonth, monthGrid, monthName } from '~~/shared/utils/calendar'
import { dateRange } from '~~/shared/utils/format'
import { addDays } from '~~/shared/utils/weekend'
import { addHubRegatta, fetchRegattaOptions, useHubEvents } from '~/services/hub'

/**
 * The team's events and regattas, as a list (`?show=past` for earlier ones) or a month (`?view=calendar&month=2027-01`), and for
 * its managers the season's regattas to plan (`?view=season`).
 */
const { data: hub, team, base, onUpdate, refresh: refreshHub } = useHub()
useSeoMeta({ title: () => `Events · ${hub.value.team.schoolName}` })

const route = useRoute()
const me = useMe()
const calendar = computed(() => route.query.view === 'calendar')
const past = computed(() => route.query.show === 'past')
const planning = computed(() => hub.value.manager && route.query.view === 'season')
const thisMonth = computed(() => hub.value.today.slice(0, 7))
const month = computed(() => (isMonth(route.query.month) ? route.query.month : thisMonth.value))
const range = computed(() => {
  if (calendar.value) {
    const days = monthGrid(month.value).flat()
    return { from: days[0], to: days.at(-1) }
  }
  return past.value ? { to: addDays(hub.value.today, -1) } : { from: hub.value.today }
})
const { data, error, refresh } = await useHubEvents(team, range)
onUpdate((e) => {
  if (e.type === 'events' || e.type === 'practice' || e.type === 'cars' || e.type === 'ready') refresh()
})
const events = computed(() => {
  const all = data.value?.events ?? []
  return !calendar.value && past.value ? all.toReversed() : all
})
const inMonth = computed(() => events.value.filter((e) => e.startDate.slice(0, 7) <= month.value && e.endDate.slice(0, 7) >= month.value))

const views = computed(() => [
  { label: 'Upcoming', to: base.value, on: !calendar.value && !past.value && !planning.value },
  { label: 'Past', to: `${base.value}?show=past`, on: !calendar.value && past.value },
  { label: 'Calendar', to: `${base.value}?view=calendar`, on: calendar.value },
  ...(hub.value.manager ? [{ label: 'Plan', to: `${base.value}?view=season`, on: planning.value }] : []),
])
/** Whether this user sails for the team, and so can say which weekends they can't. */
const sails = computed(() => hub.value.people.some((p) => p.sailorId && p.userId === me.value.user?.id))
const monthLink = (m: string) => `${base.value}?view=calendar&month=${m}`

// ---------------------------------------------------------------- adding a regatta (managers)
const adding = ref(false)
const regattas = ref<HubRegattaOption[]>([])
const action = useAction()
async function startAdding() {
  if (await action.run(async () => (regattas.value = (await fetchRegattaOptions(team.value)).regattas))) adding.value = true
}
const choices = computed(() => regattas.value.map((r) => ({ value: r.id, label: r.name, detail: dateRange(r.startDate, r.endDate) })))
async function add(id: number) {
  await action.run(async () => {
    const event = await addHubRegatta(team.value, id)
    await navigateTo(`${base.value}/events/${event.id}`)
  })
}
const arrow = 'inline-flex size-10 md:size-6 items-center justify-center rounded border border-slate-300 bg-surface text-slate-600 hover:bg-slate-50 hover:no-underline'
</script>

<template>
  <div>
    <PushOffer v-if="!calendar && !past && !planning" class="mb-3 md:hidden" @on="refreshHub" />
    <div class="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 md:mb-2 md:gap-y-1.5">
      <nav class="inline-flex overflow-hidden rounded border border-slate-300 text-ui max-md:w-full" aria-label="Events view">
        <NuxtLink
          v-for="v in views"
          :key="v.label"
          :to="v.to"
          class="border-l border-slate-300 px-2.5 py-0.5 first:border-l-0 hover:no-underline max-md:flex max-md:h-10 max-md:flex-1 max-md:items-center max-md:justify-center max-md:px-1"
          :class="v.on ? 'bg-brand text-white' : 'bg-surface text-slate-700 hover:bg-slate-50'"
          :aria-current="v.on ? 'page' : undefined"
          >{{ v.label }}</NuxtLink
        >
      </nav>
      <div v-if="calendar" class="flex items-center gap-1 text-ui max-md:w-full max-md:justify-between">
        <NuxtLink :to="monthLink(addMonths(month, -1))" :class="arrow" aria-label="Previous month">‹</NuxtLink>
        <h2 class="min-w-32 text-center text-sm font-semibold">{{ monthName(month) }}</h2>
        <NuxtLink :to="monthLink(addMonths(month, 1))" :class="arrow" aria-label="Next month">›</NuxtLink>
        <NuxtLink v-if="month !== thisMonth" :to="monthLink(thisMonth)" class="ml-1">This month</NuxtLink>
      </div>
      <span v-if="!planning" class="max-md:hidden"><AddToCalendar /></span>
      <NuxtLink v-if="sails && !calendar && !planning" :to="`${base}/weekends`" class="text-ui max-md:hidden">Weekends you can't make</NuxtLink>
      <div v-if="hub.manager && !planning" class="flex items-center gap-1.5 max-md:w-full max-md:*:flex-1 md:ml-auto">
        <SearchSelect v-if="adding" class="md:w-64" :items="choices" reset-on-pick label="Regatta to add" placeholder="Find an upcoming regatta…" @pick="(r) => add(r.value)" />
        <button v-else type="button" class="btn" :disabled="action.pending.value" @click="startAdding">Add regatta</button>
        <NuxtLink :to="`${base}/events/new`" class="btn btn-primary">New event</NuxtLink>
      </div>
    </div>
    <FormErrors :errors="action.errors.value" class="mb-2" />

    <HubTodo v-if="!calendar && !past && !planning" class="mb-3" />
    <HubSeason v-if="planning" />
    <p v-else-if="error" class="text-ui text-red-700">Could not load the events. Reload the page to try again.</p>
    <template v-else-if="calendar">
      <HubCalendar class="hidden md:block" :month="month" :events="events" :today="hub.today" />
      <HubEventTable class="md:hidden" :events="inMonth" :empty="`Nothing in ${monthName(month)}.`" />
    </template>
    <HubEventTable v-else :events="events" :empty="past ? 'No past events.' : 'Nothing coming up.'" />
    <!-- On phones after the events, which are what people come for. -->
    <div v-if="!planning" class="mt-3 flex gap-1.5 *:flex-1 md:hidden">
      <AddToCalendar />
      <NuxtLink v-if="sails" :to="`${base}/weekends`" class="btn">Weekends you can't make</NuxtLink>
    </div>
    <p v-if="hub.manager && !calendar && !past && !planning" class="mt-1.5 text-xs text-slate-500">
      Regattas you host, have a berth in on the season's schedule, or are entered in show up here by themselves. Add others,
      like ones you're an alternate for, with Add regatta.
    </p>
  </div>
</template>
