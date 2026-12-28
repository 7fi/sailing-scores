<script setup lang="ts">
const config = useRuntimeConfig()
const year = new Date().getFullYear()
</script>

<template>
  <footer class="border-t border-slate-200">
    <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-xs text-slate-500">
      <span>© {{ year }} {{ config.public.siteName }}</span>
      <NuxtLink to="/scoring" class="text-slate-600">How scoring works</NuxtLink>
      <NuxtLink to="/privacy" class="text-slate-600">Privacy policy</NuxtLink>
    </div>
  </footer>
</template>
