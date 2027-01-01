/** Counts the pages that are opened, once the site is up and the browser has nothing better to do. */
export default defineNuxtPlugin((nuxtApp) => {
  if (!useRuntimeConfig().public.posthog.key) return
  onNuxtReady(() => {
    nuxtApp.runWithContext(startCounting)
    nuxtApp.runWithContext(countPage)
    nuxtApp.hook('page:finish', () => nuxtApp.runWithContext(countPage))
  })
})
