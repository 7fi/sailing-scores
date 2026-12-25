<script setup lang="ts">
import { NEARBY_KM } from '~~/shared/utils/geo'
import { dateRange } from '~~/shared/utils/format'
import { addDays } from '~~/shared/utils/weekend'
import { removeSavedPlace, savePlace, useNearby, useSavedPlaces } from '~/services/places'
import { forecast, getPlace, placeLabel, todayAt, waterConditions, windOnDays } from '~/services/weather'
import { regattaWindText } from '~/utils/regattaWind'

/**
 * A place from the search (an Open-Meteo / GeoNames id): its weather from Open-Meteo, and the
 * venues, regattas, teams and sailors within 25 km from this site's database.
 */
definePageMeta({ validate: (route) => /^\d{1,10}$/.test(String(route.params.id)) })

const route = useRoute()
const id = Number(route.params.id)
const { data: place, error } = await useAsyncData(`place-${id}`, () => getPlace(id))
if (error.value) throw createError({ statusCode: 502, message: "The weather service isn't answering right now.", fatal: true })
if (!place.value) throw createError({ statusCode: 404, statusMessage: 'Place not found', fatal: true })
useSeoMeta({ title: () => (place.value ? placeLabel(place.value) : 'Place') })

const center = computed(() => ({ latitude: place.value!.latitude, longitude: place.value!.longitude }))
const { data: nearby } = await useNearby(center)

// Saving the place to the user's profile (logging in first if they aren't).
const me = useMe()
const loginTo = computed(() => ({ path: '/login', query: { next: route.fullPath } }))
const { data: savedPlaces, refresh: refreshSaved } = await useSavedPlaces(!!me.value.user)
const saved = computed(() => !!savedPlaces.value?.some((p) => p.id === id))
const saveAction = useAction()
async function toggleSaved() {
  if (await saveAction.run(() => (saved.value ? removeSavedPlace(id) : savePlace(place.value!)))) await refreshSaved()
}

// Weather is fetched in the browser after the page renders.
const { data: weather, error: weatherError } = useAsyncData(
  `place-weather-${id}`,
  async () => {
    const { latitude, longitude } = center.value
    const [f, water] = await Promise.all([forecast(latitude, longitude), waterConditions(latitude, longitude)])
    return { forecast: f, water }
  },
  { server: false, lazy: true },
)

/** Wind for every nearby regatta's days, forecast or past, in at most two requests. */
const { data: regattaWind } = useAsyncData(
  `place-regatta-wind-${id}`,
  async () => {
    const regattas = [...(nearby.value?.upcoming ?? []), ...(nearby.value?.recent ?? [])]
    if (!regattas.length) return new Map<number, string>()
    const today = todayAt(place.value!.timezone)
    const start = regattas.reduce((m, r) => (r.startDate < m ? r.startDate : m), regattas[0]!.startDate)
    const end = regattas.reduce((m, r) => (r.endDate > m ? r.endDate : m), regattas[0]!.endDate)
    const days = await windOnDays(center.value.latitude, center.value.longitude, start, end, today)
    return new Map(regattas.map((r) => [r.id, regattaWindText(days, r.startDate, r.endDate)]))
  },
  { server: false, lazy: true },
)

const markers = computed(() =>
  (nearby.value?.venues ?? []).map((v) => ({
    latitude: v.latitude,
    longitude: v.longitude,
    label: `${v.name} · ${v.distanceKm} km`,
    to: `/venue/${v.slug}`,
  })),
)
const events = computed(() => {
  const out: Record<string, { name: string; to: string }[]> = {}
  for (const r of nearby.value?.upcoming ?? []) {
    for (let d = r.startDate; d <= r.endDate; d = addDays(d, 1)) (out[d] ??= []).push({ name: r.name, to: `/${r.season}/${r.slug}` })
  }
  return out
})
const details = computed(() => {
  const p = place.value!
  return [
    p.admin2,
    p.population ? `Population ${p.population.toLocaleString('en-US')}` : null,
    p.elevation != null ? `${Math.round(p.elevation * 3.28084).toLocaleString('en-US')} ft above sea level` : null,
  ].filter((d): d is string => !!d)
})
const regattaSections = computed(() => [
  { key: 'upcoming', title: 'Upcoming regattas nearby', wind: 'Forecast', rows: nearby.value?.upcoming ?? [] },
  { key: 'recent', title: 'Recent regattas nearby', wind: 'Sailed in', rows: nearby.value?.recent ?? [] },
])
</script>

<template>
  <div v-if="place">
    <header class="mb-2 flex flex-wrap items-start gap-x-3 gap-y-2">
      <div class="min-w-0 flex-1">
        <h1 class="text-xl font-bold tracking-tight">{{ placeLabel(place) }}</h1>
        <p class="text-[13px] text-slate-600">
          <template v-for="(d, i) in details" :key="d">{{ i ? ' · ' : '' }}{{ d }}</template>
          <template v-if="nearby">
            · {{ nearby.venues.length || 'No' }} {{ nearby.venues.length === 1 ? 'venue' : 'venues' }} within {{ NEARBY_KM }} km
          </template>
          · <NuxtLink :to="{ path: '/search', query: { criteria: place.name } }">Search “{{ place.name }}”</NuxtLink>
        </p>
        <FormErrors :errors="saveAction.errors.value" />
      </div>
      <button
        v-if="me.user"
        type="button"
        class="btn"
        :class="{ 'btn-primary': !saved }"
        :aria-pressed="saved"
        :disabled="saveAction.pending.value"
        :title="saved ? 'Remove from your saved places' : 'Save to your profile and home page'"
        @click="toggleSaved"
      >
        {{ saved ? 'Saved' : 'Save place' }}
      </button>
      <NuxtLink v-else :to="loginTo" class="btn btn-primary hover:no-underline" title="Log in to save this place">Save place</NuxtLink>
    </header>

    <div class="mb-4 grid items-start gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div class="isolate h-80 overflow-hidden rounded border border-slate-200 bg-slate-100">
        <VenueMap
          :center="center"
          :markers="[{ ...center, label: place.name, primary: true }, ...markers]"
          :zoom="markers.length ? 12 : 11"
        />
      </div>
      <section class="min-w-0">
        <SectionHeading>Conditions <OpenMeteoCredit class="ml-auto" /></SectionHeading>
        <template v-if="weather">
          <WeatherNow :conditions="weather.forecast.current" :water="weather.water" />
          <p class="mt-2 mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Next 7 days, 10:00–16:00</p>
          <WindForecast :days="weather.forecast.days" :events="nearby?.upcoming.length ? events : undefined" />
        </template>
        <p v-else-if="weatherError" class="text-[13px] text-slate-500">The weather service isn't answering right now.</p>
        <p v-else class="text-[13px] text-slate-500">Loading conditions…</p>
      </section>
    </div>

    <p v-if="nearby && !nearby.venues.length" class="text-[13px] text-slate-500">
      No venues within {{ NEARBY_KM }} km of {{ place.name }} yet, so no regattas to show here.
    </p>

    <div v-else-if="nearby" class="grid items-start gap-x-6 gap-y-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <div class="min-w-0 space-y-4">
        <section v-for="s in regattaSections" :key="s.key">
          <SectionHeading>{{ s.title }}</SectionHeading>
          <div v-if="s.rows.length" class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
            <table class="text-[13px] leading-5">
              <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                <tr>
                  <th scope="col" class="px-2 py-1 text-left">Regatta</th>
                  <th scope="col" class="hidden px-2 py-1 text-left md:table-cell">Venue</th>
                  <th scope="col" class="px-2 py-1 text-left">Date</th>
                  <th scope="col" class="px-2 py-1 text-left">{{ s.wind }}</th>
                  <th v-if="s.key === 'recent'" scope="col" class="hidden px-2 py-1 text-left sm:table-cell">First</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr v-for="r in s.rows" :key="r.id" class="row">
                  <td class="px-2 py-1 xl:whitespace-nowrap">
                    <RowLink :to="`/${r.season}/${r.slug}`" />
                    <NuxtLink :to="`/${r.season}/${r.slug}`" class="font-medium">{{ r.name }}</NuxtLink>
                    <StatusLabel v-if="r.status === 'in_progress'" :status="r.status" class="ml-1.5 text-xs" />
                    <NuxtLink v-if="r.venue" :to="`/venue/${r.venue.slug}`" class="block text-xs md:hidden">{{ r.venue.name }}</NuxtLink>
                  </td>
                  <td class="hidden px-2 py-1 whitespace-nowrap md:table-cell">
                    <NuxtLink v-if="r.venue" :to="`/venue/${r.venue.slug}`">{{ r.venue.name }}</NuxtLink>
                  </td>
                  <td class="px-2 py-1 text-slate-600 sm:whitespace-nowrap">{{ dateRange(r.startDate, r.endDate, s.key === 'recent') }}</td>
                  <td class="px-2 py-1 text-slate-600 tabular-nums">
                    <!-- One day per line until there's room for the whole regatta on one. -->
                    <template v-if="regattaWind && regattaWind.get(r.id)">
                      <span v-for="(day, i) in regattaWind.get(r.id)!.split(' · ')" :key="i" class="block sm:whitespace-nowrap xl:inline"
                        ><span v-if="i" class="hidden xl:inline"> · </span>{{ day }}</span
                      >
                    </template>
                    <template v-else>{{ regattaWind ? '–' : '…' }}</template>
                  </td>
                  <td v-if="s.key === 'recent'" class="hidden px-2 py-1 sm:table-cell">
                    <TeamBurgee v-if="r.leader" :slug="r.leader.slug" :label="r.leader.schoolName" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="text-[13px] text-slate-500">None.</p>
        </section>
      </div>

      <aside class="space-y-4">
        <section>
          <SectionHeading>Venues within {{ NEARBY_KM }} km</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
            <li v-for="v in nearby.venues" :key="v.slug" class="row flex items-baseline gap-2 px-2 py-1">
              <RowLink :to="`/venue/${v.slug}`" />
              <NuxtLink :to="`/venue/${v.slug}`" class="font-medium">{{ v.name }}</NuxtLink>
              <span class="text-xs text-slate-500">{{ v.city }}</span>
              <span class="ml-auto text-xs text-slate-500 tabular-nums">{{ v.regattaCount }} regattas · {{ v.distanceKm }} km</span>
            </li>
          </ul>
        </section>
        <section v-if="nearby.teams.length">
          <SectionHeading>Teams that host here</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
            <li v-for="t in nearby.teams" :key="t.slug" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/teams/${t.slug}`" />
              <TeamLink :team="t" />
              <span class="ml-auto text-xs text-slate-500 tabular-nums">{{ t.regattas }}</span>
            </li>
          </ul>
        </section>
        <section v-if="nearby.sailors.length">
          <SectionHeading>Sailors who race here most</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-surface text-[13px] leading-5">
            <li v-for="s in nearby.sailors" :key="s.slug" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/profile/${s.slug}`" />
              <NuxtLink :to="`/profile/${s.slug}`" class="font-medium">{{ s.name }}</NuxtLink>
              <TeamBurgee v-if="s.team" :slug="s.team.slug" size="xs" :label="s.team.schoolName" />
              <span class="ml-auto text-xs text-slate-500 tabular-nums">{{ s.regattas }} regattas</span>
            </li>
          </ul>
        </section>
      </aside>
    </div>
  </div>
</template>
