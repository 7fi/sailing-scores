<script setup lang="ts">
import type { VenueListItem, VenueRegattaRef } from '~~/shared/types/api'
import { dateRange } from '~~/shared/utils/format'
import { useVenues } from '~/services/venues'

const { data: venues } = await useVenues()
useSeoMeta({ title: 'Venues' })

const located = computed(() =>
  (venues.value ?? []).filter(
    (v): v is VenueListItem & { latitude: number; longitude: number } => v.latitude != null && v.longitude != null,
  ),
)
// Hawaii and Alaska would zoom the map out to the whole Pacific: they're drawn but left out of
// the opening view.
const inView = (v: { longitude: number }) => v.longitude > -140
// The map fits itself to the markers; the center only matters before it does.
const center = computed(() => {
  const list = located.value.filter(inView)
  const avg = (k: 'latitude' | 'longitude') => list.reduce((sum, v) => sum + v[k], 0) / (list.length || 1)
  return { latitude: avg('latitude'), longitude: avg('longitude') }
})
const markers = computed(() =>
  located.value.map((v) => ({
    latitude: v.latitude,
    longitude: v.longitude,
    label: `${v.name} · ${v.regattaCount} regattas`,
    to: `/venue/${v.slug}`,
    fit: inView(v),
  })),
)
const place = (v: VenueListItem) => [v.city, v.state].filter(Boolean).join(', ')
const regattaTo = (r: VenueRegattaRef) => `/${r.season}/${r.slug}`
</script>

<template>
  <div>
    <h1 class="mb-2 text-xl font-bold tracking-tight">
      Venues <span class="ml-1 text-sm font-normal text-slate-500">{{ venues?.length ?? 0 }}</span>
    </h1>

    <div v-if="located.length" class="isolate mb-4 h-[440px] overflow-hidden rounded border border-slate-200 bg-slate-100">
      <VenueMap :center="center" :markers="markers" />
    </div>

    <div v-if="venues?.length" class="w-fit max-w-full overflow-x-auto rounded border border-slate-200 bg-surface">
      <table class="text-[13px] leading-5">
        <thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
          <tr>
            <th scope="col" class="px-2 py-1 text-left">Venue</th>
            <th scope="col" class="hidden px-2 py-1 text-left sm:table-cell">Location</th>
            <th scope="col" class="px-2 py-1 text-right">Regattas</th>
            <th scope="col" class="hidden px-2 py-1 text-left lg:table-cell">Hosted most by</th>
            <th scope="col" class="hidden px-2 py-1 text-left md:table-cell">Last regatta</th>
            <th scope="col" class="hidden px-2 py-1 text-left xl:table-cell">Next</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="v in venues" :key="v.slug" class="row">
            <td class="px-2 py-1">
              <RowLink :to="`/venue/${v.slug}`" />
              <NuxtLink :to="`/venue/${v.slug}`" class="font-medium">{{ v.name }}</NuxtLink>
              <span class="block text-xs text-slate-500 sm:hidden">{{ place(v) }}</span>
            </td>
            <td class="hidden px-2 py-1 whitespace-nowrap text-slate-600 sm:table-cell">{{ place(v) }}</td>
            <td class="px-2 py-1 text-right tabular-nums">{{ v.regattaCount }}</td>
            <td class="hidden px-2 py-1 whitespace-nowrap lg:table-cell"><TeamLink v-if="v.topHost" :team="v.topHost" /></td>
            <td class="hidden px-2 py-1 md:table-cell">
              <template v-if="v.last">
                <NuxtLink :to="regattaTo(v.last)">{{ v.last.name }}</NuxtLink>
                <span class="ml-1.5 text-xs whitespace-nowrap text-slate-500">{{ dateRange(v.last.startDate, v.last.endDate, true) }}</span>
              </template>
            </td>
            <td class="hidden px-2 py-1 whitespace-nowrap xl:table-cell">
              <template v-if="v.next">
                <NuxtLink :to="regattaTo(v.next)">{{ v.next.name }}</NuxtLink>
                <StatusLabel v-if="v.next.status === 'in_progress'" :status="v.next.status" class="ml-1.5 text-xs" />
                <span v-else class="ml-1.5 text-xs text-slate-500">{{ dateRange(v.next.startDate, v.next.endDate) }}</span>
              </template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else class="text-slate-500">No venues yet.</p>
  </div>
</template>
