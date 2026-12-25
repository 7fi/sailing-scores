<script setup lang="ts">
/**
 * Team name, burgee and details, then the Regattas / Roster tabs with a season picker that stays on
 * the current tab. People on a team with a hub also get its tabs, which have no season.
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
  /** Unread chat messages, on the hub's own pages. */
  unread?: number
  /** Practices this user still has to answer, on the hub's own pages. */
  toAnswer?: number
}>()

const route = useRoute()
const base = computed(() => `/teams/${props.team.slug}`)
const query = computed(() => (typeof route.query.season === 'string' ? { season: route.query.season } : {}))
const me = useMe()
const inHub = computed(() => me.value.hubs.some((h) => h.slug === props.team.slug))
const under = (path: string) => route.path === path || route.path.startsWith(`${path}/`)
const tabs = computed<{ path: string; label: string; active?: boolean }[]>(() => [
  { path: base.value, label: 'Regattas' },
  { path: `${base.value}/roster`, label: 'Roster' },
  ...(inHub.value
    ? [
        { path: `${base.value}/hub`, label: props.toAnswer ? `Events (${props.toAnswer})` : 'Events', active: under(`${base.value}/hub/events`) },
        { path: `${base.value}/hub/chat`, label: props.unread ? `Chat (${props.unread})` : 'Chat', active: under(`${base.value}/hub/chat`) },
      ]
    : []),
  ...(canManageTeam(me.value, props.team.slug) ? [{ path: `${base.value}/manage`, label: 'Manage' }] : []),
])
</script>

<template>
  <div class="mb-3">
    <header class="flex items-center gap-3">
      <TeamBurgee :slug="team.slug" size="lg" :label="`${team.schoolName} burgee`" />
      <div class="min-w-0">
        <h1 class="text-xl font-bold tracking-tight">{{ team.schoolName }}</h1>
        <p class="text-[13px] text-slate-600">
          {{ team.nickname }}<template v-if="team.conference"> · {{ team.conference.name }}</template
          ><template v-if="team.city"> · {{ team.city }}, {{ team.state }}</template>
        </p>
      </div>
    </header>
    <div class="mt-2 flex flex-wrap items-end justify-between gap-2 border-b border-slate-200">
      <nav class="-mb-px flex max-w-full gap-0.5 overflow-x-auto whitespace-nowrap" aria-label="Team pages">
        <NuxtLink
          v-for="t in tabs"
          :key="t.path"
          :to="{ path: t.path, query }"
          class="border-b-2 border-transparent px-2.5 py-1 text-[13px] font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900 hover:no-underline"
          :class="{ '!border-navy-700 !text-navy-900': t.active }"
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
