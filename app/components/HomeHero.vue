<script setup lang="ts">
/**
 * The home page's banner: tagline, search and the site's totals over a photo (public/hero.jpg).
 * The navy background and gradient keep the white text readable, and stand in if the photo is missing.
 */
defineProps<{
  totals: { regattas: number; teams: number; sailors: number; since: number | null }
  signedIn: boolean
}>()

const n = (v: number) => v.toLocaleString('en-US')
// A CSS background rather than an <img>: a missing file then shows the navy, not a broken-image icon.
const photo = { backgroundImage: 'url(/hero.jpg)' }
</script>

<template>
  <section class="relative isolate overflow-hidden bg-banner text-white">
    <div class="absolute inset-0 -z-20 bg-cover bg-center" :style="photo" aria-hidden="true" />
    <div class="absolute inset-0 -z-10 bg-linear-to-r from-banner/90 via-banner/70 to-banner/25" />
    <div class="mx-auto max-w-7xl px-3 py-8 sm:py-12">
      <h1 class="max-w-2xl text-2xl font-bold tracking-tight text-balance sm:text-4xl">The best way to view college sailing scores</h1>
      <p class="mt-2 max-w-xl text-sm text-white/85 sm:text-base">
        Live standings, full scores, sail rotations and every sailor's record, for ICSA fleet and team racing.
      </p>
      <div class="mt-4 max-w-lg">
        <SearchBox large input-id="hero-search" />
      </div>
      <p v-if="!signedIn" class="mt-2 text-[13px] text-white/75 follows:hidden">
        <NuxtLink to="/following" class="font-medium text-white underline underline-offset-2">Follow sailors</NuxtLink>
        to see their results here, no account needed.
      </p>
      <dl class="mt-5 flex flex-wrap gap-x-6 gap-y-2 sm:gap-x-8">
        <div class="flex flex-col-reverse">
          <dt class="text-[11px] font-semibold tracking-wide text-white/75 uppercase">Regattas</dt>
          <dd class="text-xl font-semibold tabular-nums">{{ n(totals.regattas) }}</dd>
        </div>
        <div class="flex flex-col-reverse">
          <dt class="text-[11px] font-semibold tracking-wide text-white/75 uppercase">Teams</dt>
          <dd class="text-xl font-semibold tabular-nums">{{ n(totals.teams) }}</dd>
        </div>
        <div class="flex flex-col-reverse">
          <dt class="text-[11px] font-semibold tracking-wide text-white/75 uppercase">Sailors</dt>
          <dd class="text-xl font-semibold tabular-nums">{{ n(totals.sailors) }}</dd>
        </div>
        <div v-if="totals.since" class="hidden flex-col-reverse sm:flex">
          <dt class="text-[11px] font-semibold tracking-wide text-white/75 uppercase">Results since</dt>
          <dd class="text-xl font-semibold tabular-nums">{{ totals.since }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>
