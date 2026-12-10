<script setup lang="ts">
import type { RegattaSummary, VenueDetails } from '~~/shared/types/api'
import { addDays } from '~~/shared/utils/weekend'
import type { VenueLocationInput } from '~~/shared/validation/schemas'
import { forecast, waterConditions } from '~/services/weather'

const route = useRoute()
const { data, error } = await useFetch<{ venue: VenueDetails; regattas: RegattaSummary[] }>(
  () => `/api/venues/${route.params.venue}`,
)
if (error.value || !data.value) throw createError({ statusCode: 404, statusMessage: 'Venue not found', fatal: true })
useSeoMeta({ title: () => data.value?.venue.name ?? 'Venue' })

const venue = computed(() => data.value!.venue)
const point = computed(() =>
  venue.value.latitude != null && venue.value.longitude != null
    ? { latitude: venue.value.latitude, longitude: venue.value.longitude }
    : null,
)

// Weather comes from Open-Meteo in the browser, after the page renders.
const { data: weather, error: weatherError } = useAsyncData(
  `venue-weather-${route.params.venue}`,
  async () => {
    const p = point.value!
    const [f, water] = await Promise.all([forecast(p.latitude, p.longitude), waterConditions(p.latitude, p.longitude)])
    return { forecast: f, water }
  },
  { server: false, lazy: true, immediate: !!point.value, watch: [point] },
)

// Site admins can correct the pin: imported venues are placed by best guess.
const me = useMe()
const editing = ref(false)
const form = reactive({ latitude: '' as string | number, longitude: '' as string | number })
function startEditing() {
  form.latitude = venue.value.latitude ?? ''
  form.longitude = venue.value.longitude ?? ''
  editing.value = true
}
const save = useAction()
const toNumber = (v: string | number) => (typeof v === 'number' ? v : v.trim() === '' ? null : Number(v))
async function saveLocation() {
  const body: VenueLocationInput = { latitude: toNumber(form.latitude), longitude: toNumber(form.longitude) }
  let saved: VenueLocationInput | undefined
  const ok = await save.run(async () => {
    saved = await $fetch<VenueLocationInput>(`/api/manage/venues/${route.params.venue}`, { method: 'PUT', body })
  })
  if (ok && saved && data.value) {
    data.value = { ...data.value, venue: { ...data.value.venue, ...saved } }
    editing.value = false
  }
}

/** Upcoming regattas here, on each of their days, for the forecast table. */
const events = computed(() => {
  const out: Record<string, { name: string; to: string }[]> = {}
  for (const r of data.value?.regattas ?? []) {
    if (r.status === 'final') continue
    for (let d = r.startDate; d <= r.endDate; d = addDays(d, 1)) (out[d] ??= []).push({ name: r.name, to: `/${r.season}/${r.slug}` })
  }
  return out
})
</script>

<template>
  <div v-if="data">
    <h1 class="text-xl font-bold tracking-tight">{{ venue.name }}</h1>
    <p class="mb-2 text-[13px] text-slate-600">
      {{ [venue.address, venue.city, venue.state].filter(Boolean).join(', ') }}
      · {{ data.regattas.length }} regattas
      <template v-if="venue.placeId">
        · <NuxtLink :to="`/details/${venue.placeId}`">Around {{ venue.city ?? 'here' }}</NuxtLink>
      </template>
      <template v-if="me.isAdmin && !editing">
        · <button type="button" class="btn-link" @click="startEditing">Edit location</button>
      </template>
    </p>

    <form v-if="editing" class="mb-3 flex flex-wrap items-end gap-2 text-[13px]" @submit.prevent="saveLocation">
      <label class="flex flex-col gap-0.5">
        <span class="text-xs text-slate-500">Latitude</span>
        <input v-model="form.latitude" type="number" step="any" min="-90" max="90" class="input w-32 tabular-nums" placeholder="42.35870" />
      </label>
      <label class="flex flex-col gap-0.5">
        <span class="text-xs text-slate-500">Longitude</span>
        <input v-model="form.longitude" type="number" step="any" min="-180" max="180" class="input w-32 tabular-nums" placeholder="-71.08720" />
      </label>
      <button type="submit" class="btn btn-primary" :disabled="save.pending.value">Save</button>
      <button type="button" class="btn" @click="editing = false">Cancel</button>
      <span class="text-xs text-slate-500">Decimal degrees; west and south are negative. Leave both empty for no map.</span>
      <FormErrors :errors="save.errors.value" class="w-full" />
    </form>

    <div v-if="point" class="mb-4 grid items-start gap-x-4 gap-y-3 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div class="isolate h-72 overflow-hidden rounded border border-slate-200 bg-slate-100">
        <VenueMap :center="point" :markers="[{ ...point, label: venue.name, primary: true }]" :zoom="13" />
      </div>
      <section class="min-w-0">
        <SectionHeading>Conditions <OpenMeteoCredit class="ml-auto" /></SectionHeading>
        <template v-if="weather">
          <WeatherNow :conditions="weather.forecast.current" :water="weather.water" />
          <p class="mt-2 mb-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Next 7 days, 10:00–16:00</p>
          <WindForecast :days="weather.forecast.days" :events="events" />
        </template>
        <p v-else-if="weatherError" class="text-[13px] text-slate-500">The weather service isn't answering right now.</p>
        <p v-else class="text-[13px] text-slate-500">Loading conditions…</p>
      </section>
    </div>

    <SectionHeading>Regattas</SectionHeading>
    <RegattaTable :regattas="data.regattas" show-year show-status group-by-week />
  </div>
</template>
