<script setup lang="ts">
/** Where the link that confirms an address ends up, with `?error=` when it didn't work. */
useSeoMeta({ title: 'Confirm your address', robots: 'noindex' })

const route = useRoute()
const me = useMe()
const settings = { path: '/settings', hash: '#notifications' }
</script>

<template>
  <div class="mx-auto max-w-xs py-6 text-[13px] text-slate-600">
    <template v-if="route.query.error">
      <h1 class="mb-1 text-xl font-bold tracking-tight text-slate-900">That link didn't work</h1>
      <p>It's incomplete or more than a day old. You can send yourself a new one from <NuxtLink :to="settings">your settings</NuxtLink>.</p>
    </template>
    <template v-else>
      <h1 class="mb-1 text-xl font-bold tracking-tight text-slate-900">Your address is confirmed</h1>
      <p>
        We'll email you when your team or a sailor claim needs you. We can also email you results, yours or those of sailors
        you follow: <NuxtLink :to="settings">choose what you get</NuxtLink> in your settings<template v-if="!me.user">, once you've logged in</template>.
      </p>
    </template>
  </div>
</template>
