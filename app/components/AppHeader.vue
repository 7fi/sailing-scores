<script setup lang="ts">
const route = useRoute()
const config = useRuntimeConfig()
const me = useMe()
const open = ref(false)
watch(
  () => route.fullPath,
  () => (open.value = false),
)

const links = [
  { to: '/', label: 'Regattas' },
  { to: '/seasons', label: 'Seasons' },
  { to: '/teams', label: 'Teams' },
  { to: '/venues', label: 'Venues' },
]
</script>

<template>
  <header class="sticky top-0 z-20 bg-navy-900 text-white">
    <div class="mx-auto flex h-11 max-w-7xl items-center gap-3 px-3">
      <NuxtLink to="/" class="flex items-center gap-1.5 text-sm font-semibold text-white hover:no-underline">
        <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true">
          <path d="M11 2 4 16h7V2Zm2 3v11h6L13 5ZM3 18c2 2.5 16 2.5 18 0l-1.5 3h-15L3 18Z" />
        </svg>
        {{ config.public.siteName }}
      </NuxtLink>
      <nav class="hidden items-center sm:flex" aria-label="Main">
        <NuxtLink
          v-for="l in links"
          :key="l.to"
          :to="l.to"
          class="rounded px-2.5 py-1 text-sm text-navy-100 hover:bg-white/10 hover:text-white hover:no-underline"
          active-class="bg-white/10 text-white"
          >{{ l.label }}</NuxtLink
        >
      </nav>
      <div class="ml-auto hidden w-64 sm:block">
        <SearchBox :initial="typeof route.query.q === 'string' ? route.query.q : ''" />
      </div>
      <NuxtLink
        :to="me.user ? '/account' : { path: '/sign-in', query: { next: route.fullPath } }"
        class="hidden max-w-40 truncate rounded px-2 py-1 text-sm text-navy-100 hover:bg-white/10 hover:text-white hover:no-underline sm:block"
        active-class="bg-white/10 text-white"
        >{{ me.user ? me.user.name : 'Sign in' }}</NuxtLink
      >
      <button
        type="button"
        class="ml-auto rounded p-1 hover:bg-white/10 sm:hidden"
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
    <div v-if="open" id="mobile-nav" class="space-y-1.5 border-t border-white/10 px-3 py-2 sm:hidden">
      <SearchBox />
      <NuxtLink v-for="l in links" :key="l.to" :to="l.to" class="block py-0.5 text-sm text-navy-100 hover:text-white">{{
        l.label
      }}</NuxtLink>
      <NuxtLink
        :to="me.user ? '/account' : { path: '/sign-in', query: { next: route.fullPath } }"
        class="block py-0.5 text-sm text-navy-100 hover:text-white"
        >{{ me.user ? `Account (${me.user.name})` : 'Sign in' }}</NuxtLink
      >
    </div>
  </header>
</template>
