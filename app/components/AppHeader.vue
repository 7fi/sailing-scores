<script setup lang="ts">
import { logOut as endSession } from '~/services/auth'
import { useSeasons } from '~/services/seasons'

const route = useRoute()
const config = useRuntimeConfig()
const me = useMe()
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
const links = computed(() => [
  // Lit on any season or regatta page, not only the current season's.
  { to: regattasTo.value, label: 'Regattas', active: !!route.params.season },
  { to: '/seasons', label: 'Seasons', active: false },
  { to: '/teams', label: 'Teams', active: false },
  { to: '/venues', label: 'Venues', active: false },
  // Only for people on a team that has turned its private hub on.
  ...(me.value.hubs[0]
    ? [{ to: `/teams/${me.value.hubs[0].slug}/hub`, label: 'Team hub', active: /^\/teams\/[^/]+\/hub(\/|$)/.test(route.path) }]
    : []),
  // Site admins only.
  ...(me.value.isAdmin ? [{ to: '/admin/users', label: 'Admin', active: route.path.startsWith('/admin') }] : []),
])

async function logOut() {
  await endSession()
  await refreshMe()
  await navigateTo('/')
}
</script>

<template>
  <header class="sticky top-0 z-20 bg-navy-900 text-white">
    <div class="mx-auto flex h-11 max-w-7xl items-center gap-3 px-3 whitespace-nowrap md:gap-1.5 lg:gap-3">
      <NuxtLink to="/" class="flex items-center gap-1.5 text-sm font-semibold text-white hover:no-underline">
        <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true">
          <path d="M11 2 4 16h7V2Zm2 3v11h6L13 5ZM3 18c2 2.5 16 2.5 18 0l-1.5 3h-15L3 18Z" />
        </svg>
        {{ config.public.siteName }}
      </NuxtLink>
      <nav class="hidden items-center md:flex" aria-label="Main">
        <NuxtLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          class="rounded px-1.5 py-1 text-sm text-navy-100 hover:bg-white/10 hover:text-white hover:no-underline lg:px-2.5"
          :class="{ 'bg-white/10 text-white': l.active }"
          active-class="bg-white/10 text-white"
          >{{ l.label }}</NuxtLink
        >
      </nav>
      <div class="ml-auto hidden w-64 min-w-14 md:block">
        <SearchBox :initial="typeof route.query.criteria === 'string' ? route.query.criteria : ''" />
      </div>
      <NuxtLink
        :to="me.user ? '/profile' : { path: '/login', query: { next: route.fullPath } }"
        class="hidden max-w-24 items-center gap-1.5 rounded px-2 py-1 text-sm text-navy-100 hover:bg-white/10 hover:text-white hover:no-underline md:flex lg:max-w-44"
        active-class="bg-white/10 text-white"
        :title="me.user ? 'Your profile' : undefined"
      >
        <svg v-if="me.user" viewBox="0 0 20 20" class="size-4 shrink-0" fill="currentColor" aria-hidden="true">
          <path d="M10 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0H3Z" />
        </svg>
        <span class="truncate">{{ me.user ? me.user.name : 'Log in' }}</span>
      </NuxtLink>
      <button
        v-if="me.user"
        type="button"
        class="hidden rounded px-2 py-1 text-sm text-navy-100 hover:bg-white/10 hover:text-white md:block"
        @click="logOut"
      >
        Log out
      </button>
      <button
        type="button"
        class="ml-auto rounded p-1 hover:bg-white/10 md:hidden"
        :aria-expanded="open"
        aria-controls="mobile-nav"
        @click="open = !open"
      >
        <span class="sr-only">Menu</span>
        <svg viewBox="0 0 20 20" class="size-5" fill="currentColor" aria-hidden="true">
          <path d="M3 5h14v1.5H3V5Zm0 4.25h14v1.5H3v-1.5Zm0 4.25h14V15H3v-1.5Z" />
        </svg>
      </button>
    </div>
    <div v-if="open" id="mobile-nav" class="space-y-1.5 border-t border-white/10 px-3 py-2 md:hidden">
      <SearchBox />
      <NuxtLink v-for="l in links" :key="l.to" :to="l.to" class="block py-0.5 text-sm text-navy-100 hover:text-white">{{
        l.label
      }}</NuxtLink>
      <NuxtLink
        :to="me.user ? '/profile' : { path: '/login', query: { next: route.fullPath } }"
        class="block py-0.5 text-sm text-navy-100 hover:text-white"
        >{{ me.user ? `Your profile (${me.user.name})` : 'Log in' }}</NuxtLink
      >
      <button v-if="me.user" type="button" class="block py-0.5 text-sm text-navy-100 hover:text-white" @click="logOut">Log out</button>
    </div>
  </header>
</template>
