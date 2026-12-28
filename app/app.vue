<script setup lang="ts">
const config = useRuntimeConfig()
useHead({
  htmlAttrs: { lang: 'en' },
  titleTemplate: (title) => (title ? `${title} · ${config.public.siteName}` : config.public.siteName),
})
// How a link to any page looks in a message. Pages with more to say use useLinkPreview.
if (import.meta.server) {
  useSeoMeta({
    description: 'The best way to view college sailing scores: live standings, full scores, sail rotations and sailor records for ICSA fleet and team racing.',
    ogSiteName: config.public.siteName,
    ogType: 'website',
    ogImage: `${useRequestURL().origin}/hero.jpg`,
    twitterCard: 'summary_large_image',
  })
}
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
