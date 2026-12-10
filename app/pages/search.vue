<script setup lang="ts">
import { currentConditions, searchPlaces, type Place } from '~/services/weather'
import { dateRange, seasonName } from '~~/shared/utils/format'
import { NEARBY_KM } from '~~/shared/utils/geo'
import { compass } from '~~/shared/utils/wind'

const route = useRoute()
const q = computed(() => (typeof route.query.criteria === 'string' ? route.query.criteria : ''))

// Places come from Open-Meteo's geocoding API; the rest is this site's own data.
// If Open-Meteo is down, the page still shows local results.
const PLACE_LIMIT = 10
const at = (list: Place[]) => list.map((p) => `${p.latitude.toFixed(4)},${p.longitude.toFixed(4)}`).join(';')

/**
 * Open-Meteo ranks matches by population, so "Newport" puts Newport, Wales ahead of Newport, RI.
 * Take its top 20, count this site's venues within 25 km of each, and list places people sail from
 * first, keeping Open-Meteo's order within each group.
 */
async function findPlaces(term: string): Promise<{ place: Place; venues: number | null }[] | null> {
  const found = await searchPlaces(term, 20).catch(() => null)
  if (!found?.length) return found && []
  const counts = await $fetch<number[]>('/api/places/venue-counts', { query: { at: at(found) } }).catch(() => null)
  return found
    .map((place, i) => ({ place, venues: counts?.[i] ?? null }))
    .sort((a, b) => Number(!!b.venues) - Number(!!a.venues))
    .slice(0, PLACE_LIMIT)
}

const [{ data: places, status: placesStatus }, { data, status }] = await Promise.all([
  useAsyncData(() => `places-${q.value}`, () => findPlaces(q.value), { watch: [q] }),
  useFetch('/api/search', { query: { q } }),
])

const placeList = computed(() => places.value ?? [])
const points = computed(() => at(placeList.value.map((r) => r.place)))

// Conditions now load after the page so they never hold up the results.
const { data: conditions } = useAsyncData(
  () => `place-conditions-${points.value}`,
  () =>
    placeList.value.length
      ? currentConditions(placeList.value.map((r) => r.place)).catch(() => null)
      : Promise.resolve(null),
  { server: false, lazy: true, watch: [points] },
)

/** County and state; the country only outside the US. */
const region = (p: Place) =>
  [p.admin2, p.admin1, p.countryCode === 'US' ? null : p.country].filter((x, i, all) => x && all.indexOf(x) === i).join(', ')

const wind = (i: number) => {
  const c = conditions.value?.[i]
  if (!c) return ''
  const speed = Math.round(c.windSpeed)
  const dir = c.windDirection != null && speed > 0 ? ` ${compass(c.windDirection)}` : ''
  const gust = c.windGusts != null && c.windGusts > c.windSpeed + 2 ? `, g${Math.round(c.windGusts)}` : ''
  return `${speed} kt${dir}${gust}`
}
const temp = (i: number) => {
  const t = conditions.value?.[i]?.temperature
  return t == null ? '' : `${Math.round(t)}°`
}

const localTotal = computed(() =>
  data.value ? data.value.regattas.length + data.value.teams.length + data.value.sailors.length + data.value.venues.length : 0,
)
const total = computed(() => localTotal.value + placeList.value.length)
const pending = computed(() => status.value === 'pending' || placesStatus.value === 'pending')
useSeoMeta({ title: () => (q.value ? `Search: ${q.value}` : 'Search') })
</script>

<template>
  <div>
    <div class="mb-3 flex flex-wrap items-center gap-3">
      <h1 class="text-xl font-bold tracking-tight">Search</h1>
      <div class="w-full max-w-md"><SearchBox :initial="q" autofocus /></div>
      <p v-if="q && !pending" class="text-[13px] text-slate-500">
        {{ total ? `${total} results for “${q}”` : `No results for “${q}”` }}
      </p>
    </div>

    <p v-if="!q" class="text-slate-500">
      Search for a town or harbor to see the venues, regattas and conditions around it, or for a regatta, team, sailor or
      venue.
    </p>

    <template v-else>
      <section v-if="placeList.length || places === null" class="mb-3">
        <SectionHeading>Places</SectionHeading>
        <p v-if="places === null" class="text-[13px] text-slate-500">Place search is unavailable right now.</p>
        <div v-else class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-white">
          <table class="text-[13px] leading-5">
            <thead class="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
              <tr>
                <th scope="col" class="px-2 py-1">Place</th>
                <th scope="col" class="hidden px-2 py-1 sm:table-cell">Region</th>
                <th scope="col" class="px-2 py-1 text-right">Wind now</th>
                <th scope="col" class="px-2 py-1 text-right">Temp</th>
                <th scope="col" class="px-2 py-1 text-right">
                  <span class="sm:hidden">Venues</span><span class="hidden sm:inline">Venues within {{ NEARBY_KM }} km</span>
                </th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="({ place: p, venues }, i) in placeList" :key="p.id" class="row">
                <td class="px-2 py-1">
                  <RowLink :to="`/details/${p.id}`" />
                  <NuxtLink :to="`/details/${p.id}`" class="font-medium">{{ p.name }}</NuxtLink>
                  <span class="block text-xs text-slate-500 sm:hidden">{{ region(p) }}</span>
                </td>
                <td class="hidden px-2 py-1 text-slate-500 sm:table-cell">{{ region(p) }}</td>
                <td class="px-2 py-1 text-right whitespace-nowrap tabular-nums">{{ wind(i) }}</td>
                <td class="px-2 py-1 text-right tabular-nums">{{ temp(i) }}</td>
                <td class="px-2 py-1 text-right tabular-nums" :class="venues ? 'font-medium' : 'text-slate-400'">
                  {{ venues ?? '' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <OpenMeteoCredit class="mt-1" />
      </section>

      <div v-if="data && localTotal" class="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <section v-if="data.regattas.length">
          <SectionHeading>Regattas</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li v-for="r in data.regattas" :key="`${r.season}/${r.slug}`" class="row flex items-baseline justify-between gap-2 px-2 py-1">
              <RowLink :to="`/${r.season}/${r.slug}`" />
              <NuxtLink :to="`/${r.season}/${r.slug}`" class="truncate font-medium">{{ r.name }}</NuxtLink>
              <span class="shrink-0 text-xs text-slate-500">{{ seasonName(r.season) }} · {{ dateRange(r.startDate, r.startDate) }}</span>
            </li>
          </ul>
        </section>
        <section v-if="data.teams.length">
          <SectionHeading>Teams</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li v-for="t in data.teams" :key="t.slug" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/teams/${t.slug}`" />
              <TeamLink :team="t" />
              <span class="ml-auto shrink-0 text-xs text-slate-500">{{ t.nickname }}</span>
            </li>
          </ul>
        </section>
        <section v-if="data.sailors.length">
          <SectionHeading>Sailors</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li v-for="s in data.sailors" :key="s.slug" class="row flex items-center gap-2 px-2 py-1">
              <RowLink :to="`/profile/${s.slug}`" />
              <NuxtLink :to="`/profile/${s.slug}`" class="shrink-0 font-medium">{{ s.name }}</NuxtLink>
              <span v-if="s.gradYear" class="text-xs text-slate-400">{{ s.gradYear }}</span>
              <span v-if="s.team" class="ml-auto inline-flex min-w-0 items-center gap-1 text-xs text-slate-500">
                <TeamBurgee :slug="s.team.slug" size="xs" />
                <span class="truncate">{{ s.team.schoolName }}</span>
              </span>
            </li>
          </ul>
        </section>
        <section v-if="data.venues.length">
          <SectionHeading>Venues</SectionHeading>
          <ul class="divide-y divide-slate-100 rounded border border-slate-200 bg-white text-[13px] leading-5">
            <li v-for="v in data.venues" :key="v.slug" class="row flex items-baseline justify-between gap-2 px-2 py-1">
              <RowLink :to="`/venue/${v.slug}`" />
              <NuxtLink :to="`/venue/${v.slug}`" class="truncate font-medium">{{ v.name }}</NuxtLink>
              <span v-if="v.city" class="shrink-0 text-xs text-slate-500">{{ v.city }}</span>
            </li>
          </ul>
        </section>
      </div>
    </template>
  </div>
</template>
