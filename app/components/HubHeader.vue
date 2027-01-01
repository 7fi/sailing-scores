<script setup lang="ts">
/**
 * The team's private pages: whose hub it is, the tabs, and the way to the public team page and to other teams' hubs.
 * From Tailwind's `lg` it's a sidebar, beside the page in a `.hub-page` grid (main.css), with the views of the events
 * under Events. Below that it's one row. On phones it's only the tabs, at the bottom of the screen, since the bar above
 * the page names the team. The Manage tab is also open to people outside the hub (site admins, and managers whose hub
 * is off), who get no Events, Chat and Attendance.
 */
const props = defineProps<{
  team: { slug: string; schoolName: string }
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
const otherHubs = computed(() => me.value.hubs.filter((h) => h.slug !== props.team.slug))
const views = computed(() => hubViews(base.value, me.value.teams.some((t) => t.slug === props.team.slug), route.query))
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
  <div
    class="md:max-lg:mb-3 md:max-lg:flex md:max-lg:flex-wrap md:max-lg:items-end md:max-lg:gap-x-4 md:max-lg:border-b md:max-lg:border-slate-200 lg:sticky lg:top-14 lg:max-h-[calc(100dvh-4.5rem)] lg:overflow-y-auto"
  >
    <header class="flex min-w-0 items-center gap-2 max-md:sr-only md:max-lg:py-1 lg:mb-3 lg:px-2">
      <TeamBurgee :slug="team.slug" size="md" />
      <h1 class="min-w-0 text-base leading-5 font-bold tracking-tight wrap-break-word">{{ team.schoolName }}<span class="sr-only"> team hub</span></h1>
    </header>
    <!-- At the bottom of the screen on phones, in reach of a thumb. -->
    <nav
      class="max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-20 max-md:grid max-md:h-[var(--tabs)] max-md:auto-cols-fr max-md:grid-flow-col max-md:border-t max-md:border-slate-200 max-md:bg-surface max-md:pb-[env(safe-area-inset-bottom)] md:max-lg:-mb-px md:max-lg:flex md:max-lg:gap-0.5 lg:space-y-0.5"
      aria-label="Team hub pages"
    >
      <template v-for="t in tabs" :key="t.path">
        <NuxtLink
          :to="t.path"
          class="font-medium text-slate-600 hover:no-underline max-md:flex max-md:flex-col max-md:items-center max-md:justify-center max-md:gap-0.5 max-md:text-[11px] md:text-ui md:hover:text-slate-900 md:max-lg:border-b-2 md:max-lg:border-transparent md:max-lg:px-2.5 md:max-lg:py-1 md:max-lg:hover:border-slate-300 lg:flex lg:items-center lg:gap-2 lg:rounded lg:px-2 lg:py-1 lg:hover:bg-slate-100"
          :class="{ '!text-navy-700 md:!text-navy-900 md:max-lg:!border-navy-700 lg:!bg-navy-100': t.active }"
          :aria-current="t.active ? 'page' : undefined"
        >
          <span class="relative md:max-lg:hidden">
            <svg viewBox="0 0 24 24" class="size-6 lg:size-4.5" fill="none" stroke="currentColor" :stroke-width="t.active ? 2.2 : 1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="t.icon" /></svg>
            <CountBadge v-if="t.count" :count="t.count" :urgent="t.urgent" class="absolute -top-1 left-3.5 lg:hidden" />
          </span>
          {{ t.label }}<template v-if="t.count"><span class="max-md:sr-only lg:sr-only"> ({{ t.count }})</span></template>
          <CountBadge v-if="t.count" :count="t.count" :urgent="t.urgent" class="ml-auto max-lg:hidden" />
        </NuxtLink>
        <ul v-if="t.path === base && t.active" class="ml-4 space-y-0.5 border-l border-slate-200 pl-2 max-lg:hidden" aria-label="Events view">
          <li v-for="v in views" :key="v.label">
            <NuxtLink
              :to="v.to"
              class="block rounded px-2 py-0.5 text-ui text-slate-600 hover:bg-slate-100 hover:text-slate-900 hover:no-underline"
              :class="{ 'font-semibold !text-navy-900': v.on && route.path === base }"
              :aria-current="v.on && route.path === base ? 'page' : undefined"
              >{{ v.label }}</NuxtLink
            >
          </li>
        </ul>
      </template>
    </nav>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-ui max-md:hidden md:max-lg:ml-auto md:max-lg:py-1 lg:mt-3 lg:flex-col lg:items-start lg:border-t lg:border-slate-200 lg:px-2 lg:pt-3">
      <NuxtLink :to="{ path: `/teams/${team.slug}`, query: seasonQuery(route.query) }">Public team page</NuxtLink>
      <NuxtLink v-if="inHub(me, team.slug)" :to="`${base}/notifications`">Notifications</NuxtLink>
      <button v-if="install" type="button" class="btn-link" @click="installHub">Install the app</button>
      <NuxtLink v-for="h in otherHubs" :key="h.slug" :to="`/hub/${h.slug}`" class="inline-flex items-center gap-1.5" :title="`${h.schoolName} team hub`">
        <TeamBurgee :slug="h.slug" size="xs" /><span class="max-lg:sr-only">{{ h.schoolName }}</span>
      </NuxtLink>
    </div>
  </div>
</template>
