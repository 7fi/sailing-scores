<script setup lang="ts">
import type { TeamRef } from '~~/shared/types/api'

/**
 * Who a profile is about, at the top of each of its pages, with the tabs between them for someone who sails. The
 * default slot goes on after the team and class year.
 */
const props = defineProps<{ person: { slug: string; name: string; team: TeamRef | null; gradYear: number | null; transferredFrom: TeamRef[] }; sails: boolean }>()
defineSlots<{ default?: () => unknown; details?: () => unknown; actions?: () => unknown }>()

const route = useRoute()
const base = computed(() => `/profile/${props.person.slug}`)
/** Your own page to edit, /profile, counts as the first. */
const tabs = computed(() => [
  { path: base.value, label: 'Profile', active: route.path !== `${base.value}/stats` },
  { path: `${base.value}/stats`, label: 'Stats', active: route.path === `${base.value}/stats` },
])
</script>

<template>
  <div class="mb-3">
    <header class="flex flex-wrap items-start gap-x-3 gap-y-2">
      <TeamBurgee v-if="person.team" :slug="person.team.slug" size="md" class="mt-1" />
      <!-- With less room than that beside it, what's on the right goes below. -->
      <div class="min-w-0 flex-[1_1_12rem]">
        <h1 class="text-xl font-bold tracking-tight break-words">{{ person.name }}</h1>
        <p class="text-[13px] text-slate-600">
          <NuxtLink v-if="person.team" :to="`/teams/${person.team.slug}`">{{ person.team.schoolName }}</NuxtLink>
          <span v-if="person.team && person.gradYear"> · </span>
          <template v-if="person.gradYear">Class of {{ person.gradYear }}</template>
          <slot />
        </p>
        <p v-if="person.transferredFrom.length" class="flex flex-wrap items-center gap-x-1.5 text-[13px] text-slate-600">
          Transferred from
          <template v-for="(t, i) in person.transferredFrom" :key="t.slug"><span v-if="i">and</span><TeamLink :team="t" size="xs" /></template>
        </p>
        <slot name="details" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <slot name="actions" />
        <CompareLink v-if="sails" :slug="person.slug" />
        <FollowButton v-if="sails" :slug="person.slug" :name="person.name" />
      </div>
    </header>
    <nav v-if="sails" class="mt-2 flex gap-0.5 border-b border-slate-200" aria-label="Profile pages">
      <NuxtLink
        v-for="t in tabs"
        :key="t.path"
        :to="t.path"
        class="-mb-px border-b-2 border-transparent px-2.5 py-1 text-[13px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:no-underline"
        :class="{ '!border-navy-700 !text-navy-900': t.active }"
        :aria-current="t.active ? 'page' : undefined"
        >{{ t.label }}</NuxtLink
      >
    </nav>
  </div>
</template>
