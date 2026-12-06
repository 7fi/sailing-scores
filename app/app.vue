<script setup lang="ts">
const config = useRuntimeConfig()
useHead({
  htmlAttrs: { lang: 'en' },
  titleTemplate: (title) => (title ? `${title} · ${config.public.siteName}` : config.public.siteName),
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
