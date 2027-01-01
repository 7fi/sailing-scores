<script setup lang="ts">
const config = useRuntimeConfig()
const year = new Date().getFullYear()
const me = useMe()
const advanced = useAdvancedMode()
</script>

<template>
  <footer class="border-t border-slate-200">
    <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 text-xs text-slate-500">
      <span>© {{ year }} {{ config.public.siteName }}</span>
      <NuxtLink to="/scoring" class="text-slate-600">How scoring works</NuxtLink>
      <NuxtLink to="/privacy" class="text-slate-600">Privacy policy</NuxtLink>
      <NuxtLink to="/contact" class="text-slate-600">Contact</NuxtLink>
      <!-- With an account it's among the settings on your profile. -->
      <label v-if="!me.user" class="flex items-center gap-1.5 sm:ml-auto" title="Shows extra graphs and tables">
        <input v-model="advanced" type="checkbox" class="accent-navy-700" /> Advanced stats
      </label>
    </div>
  </footer>
</template>
