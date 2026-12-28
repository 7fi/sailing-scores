<script setup lang="ts">
import type { Rank } from '~~/shared/types/api'
import { ranksText } from '~~/shared/utils/rankings'

/**
 * Team name, burgee and details, then the Regattas / Roster and rankings tabs with a season picker that
 * stays on the current tab. This is the public side of a team; its own people also get links to the private
 * side (HubHeader).
 */
const props = defineProps<{
  team: {
    slug: string
    schoolName: string
    nickname: string
    city: string | null
    state: string | null
    conference: { abbreviation: string; name: string } | null
  }
  season?: { slug: string; name: string }
  seasons?: { slug: string; name: string }[]
  ranks?: Rank[]
}>()

const route = useRoute()
const base = computed(() => `/teams/${props.team.slug}`)
/** The season the page is on goes along to the other tab. A page about one day is in that day's season. */
const query = computed(() => (route.query.day ? seasonQuery({ season: props.season?.slug }) : seasonQuery(route.query)))
const me = useMe()
const tabs = computed(() => [
  { path: base.value, label: 'Regattas' },
  { path: `${base.value}/roster`, label: 'Roster and rankings' },
])
</script>

<template>
  <div class="mb-3">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:flex-nowrap">
      <TeamBurgee :slug="team.slug" size="lg" :label="`${team.schoolName} burgee`" />
      <div class="min-w-0 flex-1">
        <h1 class="text-xl font-bold tracking-tight">{{ team.schoolName }}</h1>
        <p class="text-[13px] text-slate-600">
          {{ team.nickname }}<template v-if="team.conference"> · {{ team.conference.name }}</template
          ><template v-if="team.city"> · {{ team.city }}, {{ team.state }}</template>
          <template v-if="ranks?.length"> · Ranked <NuxtLink :to="{ path: `${base}/roster`, query }">{{ ranksText(ranks) }}</NuxtLink></template>
        </p>
      </div>
      <!-- On phones these go under the name, which needs the width. -->
      <div v-if="inHub(me, team.slug) || canManageTeam(me, team.slug)" class="flex w-full shrink-0 gap-1.5 sm:w-auto">
        <NuxtLink v-if="inHub(me, team.slug)" :to="`/hub/${team.slug}`" class="btn">Team hub</NuxtLink>
        <NuxtLink v-if="canManageTeam(me, team.slug)" :to="{ path: `/hub/${team.slug}/manage`, query }" class="btn">Manage</NuxtLink>
      </div>
    </header>
    <AskToManage :team="team" class="mt-1" />
    <div class="mt-2 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200">
      <nav class="-mb-px flex max-w-full gap-0.5 overflow-x-auto whitespace-nowrap" aria-label="Team pages">
        <NuxtLink
          v-for="t in tabs"
          :key="t.path"
          :to="{ path: t.path, query }"
          class="border-b-2 border-transparent px-2.5 py-1 text-[13px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:no-underline"
          exact-active-class="!border-navy-700 !text-navy-900"
          >{{ t.label }}</NuxtLink
        >
      </nav>
      <SeasonPicker
        v-if="season && seasons?.length"
        class="mb-1"
        :seasons="seasons"
        :current="season.slug"
        :to="(s) => `${route.path}?season=${s}`"
      />
    </div>
  </div>
</template>
