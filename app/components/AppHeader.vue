<script setup lang="ts">
import { logOut as endSession } from '~/services/auth'
import { useSeasons } from '~/services/seasons'

const route = useRoute()
const config = useRuntimeConfig()
const me = useMe()
const { dark, toggle } = useTheme()
const open = ref(false)
watch(
  () => route.fullPath,
  () => (open.value = false),
)

// "Regattas" opens the current season's schedule (the home page if there are no seasons yet).
const { data: seasons } = useSeasons()
const regattasTo = computed(() => {
  const season = seasons.value?.find((s) => s.current) ?? seasons.value?.[0]
  return season ? `/${season.slug}` : '/'
})
const messages = computed(() => me.value.feedbackWaiting)
const messagesTitle = computed(() => `${messages.value} ${messages.value === 1 ? 'message' : 'messages'} from the contact page`)
const links = computed<{ to: string; label: string; active: boolean; count?: number }[]>(() => [
  // Lit on any season or regatta page, not only the current season's.
  { to: regattasTo.value, label: 'Regattas', active: !!route.params.season },
  { to: '/rankings', label: 'Rankings', active: route.path.startsWith('/rankings') },
  { to: '/teams', label: 'Teams', active: false },
  { to: '/venues', label: 'Venues', active: false },
  { to: '/following', label: 'Following', active: false },
  // Site admins only. With messages from the contact page waiting, it opens those.
  ...(me.value.isAdmin ? [{ to: messages.value ? '/admin/feedback' : '/admin/users', label: 'Admin', active: route.path.startsWith('/admin'), count: messages.value }] : []),
])

// The way into your own team's private pages. With several teams it's the one you have open, else the first.
const onHub = computed(() => route.path.startsWith('/hub/'))
const inHubPages = computed(() => onHub.value || route.path === '/hub')
const team = computed(() => {
  const teams = myTeams(me.value)
  return (onHub.value && teams.find((t) => t.slug === route.params.team)) || teams[0]
})
/**
 * In the hub on phones, this bar and its menu are the hub's own: the team in place of the site's name, and first in the
 * menu what the hub has no tab for. Null for a site admin looking after someone else's team.
 */
const hubTeam = computed(() => (onHub.value && team.value?.slug === route.params.team ? team.value : null))
const install = useInstallPrompt()
const hubLinks = computed(() => {
  if (!hubTeam.value) return []
  const { slug } = hubTeam.value
  return [
    ...(inHub(me.value, slug) ? [{ to: `/hub/${slug}/notifications`, label: 'Notifications' }] : []),
    { to: `/teams/${slug}`, label: 'Public team page' },
    ...myTeams(me.value).filter((t) => t.slug !== slug).map((t) => ({ to: t.to, label: `${t.schoolName} team hub` })),
  ]
})
const menuLink = 'block py-1.5 text-sm text-white/85 hover:text-white'

/** Sailor claims and requests to manage a team waiting for the user, which their profile page lists. */
const toReview = computed(() => claimsWaiting(me.value) + requestsWaiting(me.value))
const reviewTitle = computed(() => {
  const [claims, requests] = [claimsWaiting(me.value), requestsWaiting(me.value)]
  const parts = [claims && `${claims} sailor ${claims === 1 ? 'claim' : 'claims'}`, requests && `${requests} ${requests === 1 ? 'request' : 'requests'} to manage a team`]
  return `${parts.filter(Boolean).join(' and ')} to review`
})

async function logOut() {
  await endSession()
  await refreshMe()
  await navigateTo('/')
}
</script>

<template>
  <header class="sticky top-0 z-20 bg-banner text-white">
    <div class="mx-auto flex h-11 max-w-7xl items-center gap-3 px-3 whitespace-nowrap md:gap-1.5 lg:gap-3">
      <NuxtLink v-if="hubTeam" :to="hubTeam.to" class="flex min-w-0 items-center gap-2 text-base font-semibold text-white hover:no-underline md:hidden">
        <TeamBurgee :slug="hubTeam.slug" size="sm" class="shrink-0 drop-shadow-[0_0_0.5px_white]" />
        <span class="truncate">{{ hubTeam.schoolName }}</span>
      </NuxtLink>
      <NuxtLink to="/" class="flex items-center gap-1.5 text-sm font-semibold text-white hover:no-underline" :class="{ 'max-md:hidden': hubTeam }">
        <SiteLogo class="size-7" />
        {{ config.public.siteName }}
      </NuxtLink>
      <nav class="hidden items-center md:flex" aria-label="Main">
        <NuxtLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          class="rounded px-1.5 py-1 text-sm text-white/85 hover:bg-white/10 hover:text-white hover:no-underline lg:px-2.5"
          :class="{ 'bg-white/10 text-white': l.active }"
          active-class="bg-white/10 text-white"
          >{{ l.label }}<span v-if="l.count" class="ml-1.5 rounded-full bg-amber-500 px-1.5 text-[11px] leading-4 font-semibold text-black" :title="messagesTitle">{{ l.count }}<span class="sr-only"> {{ messagesTitle }}</span></span></NuxtLink
        >
      </nav>
      <div class="ml-auto hidden w-64 min-w-14 md:block">
        <SearchBox :initial="typeof route.query.criteria === 'string' ? route.query.criteria : ''" />
      </div>
      <NuxtLink
        v-if="team"
        :to="team.to"
        class="hidden max-w-24 items-center gap-1.5 rounded px-2 py-1 text-sm text-white/85 hover:bg-white/10 hover:text-white hover:no-underline md:flex lg:max-w-52"
        :class="{ 'bg-white/10 text-white': onHub }"
        :title="`${team.schoolName} team hub`"
      >
        <!-- Navy and black burgees need an outline to show on the banner. -->
        <TeamBurgee :slug="team.slug" size="sm" class="drop-shadow-[0_0_0.5px_white]" />
        <span class="truncate max-lg:sr-only">{{ team.schoolName }}</span>
      </NuxtLink>
      <!-- Your name opens your profile; hovering it (or tabbing to it) shows Settings and Log out. Touch screens have those on the profile page. -->
      <div class="group/user relative hidden md:block">
        <NuxtLink
          :to="me.user ? '/profile' : { path: '/login', query: { next: route.fullPath } }"
          class="flex max-w-24 items-center gap-1.5 rounded px-2 py-1 text-sm text-white/85 hover:bg-white/10 hover:text-white hover:no-underline lg:max-w-44"
          active-class="bg-white/10 text-white"
        >
          <svg v-if="me.user" viewBox="0 0 20 20" class="size-4 shrink-0" fill="currentColor" aria-hidden="true">
            <path d="M10 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0H3Z" />
          </svg>
          <!-- Tablets have no room for the name beside every nav link: the icon stands alone there. -->
          <span class="truncate" :class="{ 'max-lg:sr-only': me.user }">{{ me.user ? me.user.name : 'Log in' }}</span>
          <span v-if="toReview" class="rounded-full bg-amber-500 px-1.5 text-[11px] leading-4 font-semibold text-black" :title="reviewTitle">
            {{ toReview }}<span class="sr-only"> {{ reviewTitle }}</span>
          </span>
        </NuxtLink>
        <!-- The gap above the menu is padding, so the pointer can cross it without closing the menu. -->
        <div
          v-if="me.user"
          class="absolute top-full right-0 z-30 hidden min-w-full pt-1 group-hover/user:block group-has-[:focus-visible]/user:block"
        >
          <div class="rounded border border-slate-200 bg-surface py-1 shadow-lg">
            <NuxtLink to="/settings" class="block px-3 py-1 text-[13px] text-slate-700 hover:bg-navy-50 hover:no-underline">Settings</NuxtLink>
            <button type="button" class="block w-full px-3 py-1 text-left text-[13px] text-slate-700 hover:bg-navy-50" @click="logOut">
              Log out
            </button>
          </div>
        </div>
      </div>
      <button
        type="button"
        class="ml-auto rounded p-2 text-white/85 hover:bg-white/10 hover:text-white md:ml-0"
        :aria-pressed="dark"
        aria-label="Dark mode"
        :title="dark ? 'Switch to light mode' : 'Switch to dark mode'"
        @click="toggle"
      >
        <!-- The icon is what you get by clicking: a sun in dark mode, a moon in light. -->
        <svg v-if="dark" viewBox="0 0 20 20" class="size-4" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true">
          <circle cx="10" cy="10" r="3.5" />
          <path d="M10 1.5v2M10 16.5v2M1.5 10h2M16.5 10h2M4 4l1.4 1.4M14.6 14.6 16 16M4 16l1.4-1.4M14.6 5.4 16 4" />
        </svg>
        <svg v-else viewBox="0 0 20 20" class="size-4" fill="currentColor" aria-hidden="true">
          <path d="M8 2.2a8 8 0 1 0 9.8 9.8A6.5 6.5 0 0 1 8 2.2Z" />
        </svg>
      </button>
      <button
        type="button"
        class="relative -mr-1.5 rounded p-2 hover:bg-white/10 md:hidden"
        :aria-expanded="open"
        aria-controls="mobile-nav"
        @click="open = !open"
      >
        <span class="sr-only">Menu</span>
        <span v-if="toReview || messages" class="absolute top-1 right-1 size-2 rounded-full bg-amber-500" :title="toReview ? reviewTitle : messagesTitle" />
        <svg viewBox="0 0 20 20" class="size-5" fill="currentColor" aria-hidden="true">
          <path d="M3 5h14v1.5H3V5Zm0 4.25h14v1.5H3v-1.5Zm0 4.25h14V15H3v-1.5Z" />
        </svg>
      </button>
    </div>
    <div v-if="open" id="mobile-nav" class="max-h-[calc(100dvh-2.75rem)] overflow-y-auto overscroll-contain border-t border-white/10 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden">
      <div v-if="hubTeam" class="mb-2 border-b border-white/10 pb-2">
        <NuxtLink v-for="l in hubLinks" :key="l.to" :to="l.to" :class="menuLink">{{ l.label }}</NuxtLink>
        <button v-if="install" type="button" :class="menuLink" @click="installHub">Install the app</button>
      </div>
      <SearchBox class="mb-1.5" />
      <NuxtLink v-for="l in links" :key="l.to" :to="l.to" :class="menuLink">{{ l.label }}<span v-if="l.count" class="ml-1.5 text-amber-500">{{ messagesTitle }}</span></NuxtLink>
      <NuxtLink v-if="team && !hubTeam" :to="team.to" :class="menuLink">Your team ({{ team.schoolName }})</NuxtLink>
      <NuxtLink
        :to="me.user ? '/profile' : { path: '/login', query: { next: route.fullPath } }"
        :class="menuLink"
        >{{ me.user ? `Your profile (${me.user.name})` : 'Log in' }}<span v-if="toReview" class="ml-1.5 text-amber-500">{{ reviewTitle }}</span></NuxtLink
      >
      <NuxtLink v-if="me.user" to="/settings" :class="menuLink">Settings</NuxtLink>
      <!-- Everywhere else it's in the footer, which the hub doesn't have on phones. -->
      <NuxtLink v-if="inHubPages" to="/contact" :class="menuLink">Contact</NuxtLink>
      <button v-if="me.user" type="button" :class="menuLink" @click="logOut">Log out</button>
    </div>
  </header>
</template>
