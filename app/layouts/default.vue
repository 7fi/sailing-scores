<script setup lang="ts">
/** In the team hub, phones get an app: its own bar at the top, tabs at the bottom, and no footer. */
const route = useRoute()
const hub = computed(() => route.path === '/hub' || route.path.startsWith('/hub/'))
</script>

<template>
  <div class="flex min-h-screen flex-col" :class="{ hub }">
    <AppHeader />
    <!-- Full-width content above the page, such as the home page's hero. -->
    <slot name="hero" />
    <main class="mx-auto w-full max-w-7xl flex-1 px-3 py-3" :class="{ 'max-md:pb-[calc(var(--tabs)+0.75rem)]': hub }">
      <slot />
    </main>
    <AppFooter :class="{ 'max-md:hidden': hub }" />
    <PrivacyNotice />
  </div>
</template>
