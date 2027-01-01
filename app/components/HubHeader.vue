<script setup lang="ts">
/**
 * The team's private pages: whose hub it is, the way back to the public team page, and the tabs. On phones only the
 * tabs, at the bottom of the screen, since the bar above the page names the team. The Manage tab is also open to people
 * outside the hub (site admins, and managers whose hub is off), who get no Events, Chat and Attendance.
 */
const props = defineProps<{
  team: { slug: string; schoolName: string }
  /** The season picker, on pages that have a season. */
  season?: { slug: string; name: string }
  seasons?: { slug: string; name: string }[]
  /** Unread chat messages (unreadIn in composables/useHub.ts). */
  unread?: ReturnType<typeof unreadIn>
  /** Practices this user still has to answer. */
  toAnswer?: number
}>()

useHubApp()
const install = useInstallPrompt()

const route = useRoute()
const me = useMe()
const base = computed(() => `/hub/${props.team.slug}`)
/** Sailor claims and requests to manage the team, to approve or turn down. */
const waiting = computed(() => claimsWaiting(me.value, props.team.slug) + requestsWaiting(me.value, props.team.slug))
const under = (path: string) => route.path === path || route.path.startsWith(`${path}/`)

const ICONS = {
  events: 'M7 3v3m10-3v3M4 9.5h16M5.5 5h13A1.5 1.5 0 0 1 20 6.5v12a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-12A1.5 1.5 0 0 1 5.5 5Z',
  chat: 'M5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H11l-4.5 4v-4h-1A1.5 1.5 0 0 1 4 14.5v-9A1.5 1.5 0 0 1 5.5 4Z',
  attendance: 'm8 12.3 2.7 2.7L16 9.5M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z',
  manage: 'M9 11a3.3 3.3 0 1 0 0-6.6A3.3 3.3 0 0 0 9 11Zm-6 8.5C3 16.2 5.5 14 9 14s6 2.2 6 5.5M16 4.8a3.2 3.2 0 0 1 0 6M17.5 14.3c2.1.7 3.5 2.5 3.5 5.2',
}
interface Tab {
  path: string
  label: string
  icon: string
  active: boolean
  count?: number
  /** The count is of something for this user in particular. */
  urgent?: boolean
}
const tabs = computed<Tab[]>(() => [
  ...(inHub(me.value, props.team.slug)
    ? [
        {
          path: base.value, label: 'Events', icon: ICONS.events, count: props.toAnswer, urgent: true,
          active: route.path === base.value || under(`${base.value}/events`) || under(`${base.value}/weekends`),
        },
        { path: `${base.value}/chat`, label: 'Chat', icon: ICONS.chat, count: props.unread?.count, urgent: props.unread?.pinged, active: under(`${base.value}/chat`) },
        { path: `${base.value}/attendance`, label: 'Attendance', icon: ICONS.attendance, active: under(`${base.value}/attendance`) },
      ]
    : []),
  ...(canManageTeam(me.value, props.team.slug)
    ? [{ path: `${base.value}/manage`, label: 'Manage', icon: ICONS.manage, count: waiting.value, urgent: true, active: under(`${base.value}/manage`) }]
    : []),
])
</script>

<template>
  <div class="md:mb-3">
    <header class="flex items-center gap-3 max-md:sr-only">
      <TeamBurgee :slug="team.slug" size="lg" :label="`${team.schoolName} burgee`" />
      <div class="min-w-0">
        <h1 class="text-xl font-bold tracking-tight">{{ team.schoolName }}</h1>
        <p class="flex flex-wrap gap-x-3 text-ui text-slate-600 max-md:hidden">
          Team hub
          <NuxtLink :to="{ path: `/teams/${team.slug}`, query: seasonQuery(route.query) }">Public team page</NuxtLink>
          <NuxtLink v-if="inHub(me, team.slug)" :to="`${base}/notifications`">Notifications</NuxtLink>
          <button v-if="install" type="button" class="btn-link" @click="installHub">Install the app</button>
        </p>
      </div>
    </header>
    <div class="flex flex-wrap items-end justify-between gap-2 border-slate-200 md:mt-2 md:border-b">
      <!-- At the bottom of the screen on phones, in reach of a thumb. -->
      <nav
        class="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:grid max-md:h-[var(--tabs)] max-md:auto-cols-fr max-md:grid-flow-col max-md:border-t max-md:border-slate-200 max-md:bg-surface max-md:pb-[env(safe-area-inset-bottom)] md:-mb-px md:flex md:gap-0.5"
        aria-label="Team hub pages"
      >
        <NuxtLink
          v-for="t in tabs"
          :key="t.path"
          :to="t.path"
          class="border-transparent font-medium text-slate-600 hover:no-underline max-md:flex max-md:flex-col max-md:items-center max-md:justify-center max-md:gap-0.5 max-md:text-[11px] md:border-b-2 md:px-2.5 md:py-1 md:text-ui md:hover:border-slate-300 md:hover:text-slate-900"
          :class="{ '!text-navy-700 md:!border-navy-700 md:!text-navy-900': t.active }"
          :aria-current="t.active ? 'page' : undefined"
        >
          <span class="relative md:hidden">
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" :stroke-width="t.active ? 2.2 : 1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="t.icon" /></svg>
            <CountBadge v-if="t.count" :count="t.count" :urgent="t.urgent" class="absolute -top-1 left-3.5" />
          </span>
          {{ t.label }}<template v-if="t.count"><span class="max-md:sr-only"> ({{ t.count }})</span></template>
        </NuxtLink>
      </nav>
      <SeasonPicker
        v-if="season && seasons?.length"
        class="mb-1 max-md:mb-3"
        :seasons="seasons"
        :current="season.slug"
        :to="(s) => `${route.path}?season=${s}`"
      />
    </div>
  </div>
</template>
